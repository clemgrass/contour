import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';

// El motor real contra el build de producción (dist/, puerto 4174): ORT con
// hilos, los modelos desde /modelo/ y OPFS (specs del #50 y el #51; ADR 0015,
// 0016, 0023 y 0024). Cada test tiene su propio contexto de navegador, así
// que OPFS y localStorage empiezan vacíos. La revisión final de CSP
// (global-teardown.ts) cubre los workers.
//
// De a uno: Normal usa ~1,3 GB, y la suite corre con un límite de memoria.
// Máximo detalle (~2,6 GB) no entra en la suite: se prueba a mano.
test.describe.configure({ mode: 'serial', timeout: 150_000 });

const photo = (name: string, file: string) => ({
  name,
  mimeType: 'image/png',
  buffer: readFileSync(`test/fixtures/photos/${file}`),
});
const figure = photo('figura.png', 'figure.png');
const empty = photo('degradado.png', 'empty.png');
const DONE = { timeout: 120_000 };

type QualityName = 'Rápido' | 'Normal';

async function choose(page: Page, quality: QualityName) {
  await page.getByRole('radio', { name: new RegExp(`^${quality}`) }).check();
}

async function pick(page: Page, file = figure) {
  await page.locator('main input[type="file"]').first().setInputFiles(file);
}

async function removeBackground(page: Page, quality: QualityName) {
  await choose(page, quality);
  await pick(page);
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
}

const question = (page: Page) =>
  page.getByRole('region', { name: 'Guardar la calidad' });

function modelRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/modelo/')) {
      urls.push(request.url());
    }
  });
  return urls;
}

// Lo que hay en OPFS bajo modelo/<carpeta>/.
const storedChunks = (page: Page) =>
  page.evaluate(async () => {
    const names: string[] = [];
    try {
      const root = await navigator.storage.getDirectory();
      const models = await root.getDirectoryHandle('modelo');
      for await (const [dir, handle] of (
        models as unknown as {
          entries(): AsyncIterable<[string, FileSystemDirectoryHandle]>;
        }
      ).entries()) {
        for await (const name of (
          handle as unknown as { keys(): AsyncIterable<string> }
        ).keys()) {
          names.push(`${dir}/${name}`);
        }
      }
    } catch {
      // Sin modelo/ todavía.
    }
    return names;
  });

test('runs MODNet with 4 threads, isolated', async ({ page }) => {
  const workers: string[] = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto('/');
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  await removeBackground(page, 'Rápido');
  // El worker del motor es un hilo; ORT crea los otros 3 desde su chunk.
  expect(workers.filter((url) => /\/assets\/ort\.wasm/.test(url))).toHaveLength(
    3,
  );
});

// 10:1 pasa el tope de píxeles de Rápido (MODNET_MAX_PIXELS) y entra a
// 2240 × 224: la máscara, sin 512 en el lado menor, se escala a la foto
// (52c, docs/specs/2026-12-03-tope-rapido.md).
test('Rápido removes the background of a very wide photo', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page, photo('panoramica.png', 'wide.png'));
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('removes the background with Normal', async ({ page }) => {
  const requests = modelRequests(page);
  await page.goto('/');
  // En el computador, Normal viene elegida (spec de la app, "Calidad").
  await expect(page.getByRole('radio', { name: /^Normal/ })).toBeChecked();
  await removeBackground(page, 'Normal');
  expect(requests.length).toBeGreaterThan(0);
});

test('an image without a subject shows no-subject', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Normal');
  await pick(page, empty);
  await expect(
    page.getByText(
      'No encontramos un sujeto claro en esta foto. Prueba con otra calidad.',
    ),
  ).toBeVisible(DONE);
});

test('Guardar keeps the quality for the next visit', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  await question(page)
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
  await expect.poll(() => storedChunks(page)).not.toEqual([]);
  await page.reload();
  const requests = modelRequests(page);
  await removeBackground(page, 'Rápido');
  expect(requests).toEqual([]);
});

test('No guardar leaves nothing stored', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  await question(page).getByRole('button', { name: 'No guardar' }).click();
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
  expect(await storedChunks(page)).toEqual([]);
  await page.reload();
  const requests = modelRequests(page);
  await removeBackground(page, 'Rápido');
  // La pregunta no vuelve, y el modelo se baja de nuevo.
  await expect(question(page)).toHaveCount(0);
  expect(requests.length).toBeGreaterThan(0);
  expect(await storedChunks(page)).toEqual([]);
});

test('downloads again after OPFS is cleared', async ({ page }) => {
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  await question(page)
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('modelo', { recursive: true });
  });
  await page.reload();
  const requests = modelRequests(page);
  await removeBackground(page, 'Rápido');
  expect(requests.length).toBeGreaterThan(0);
});

// Cambiar la calidad a mitad de la descarga (#46): la descarga de Rápido se
// corta, la foto vuelve a empezar con Normal y termina.
test('switching from Rápido to Normal mid-download finishes', async ({
  page,
}) => {
  // Cada trozo tarda 1,5 s más: así se alcanza a ver la descarga de Rápido,
  // que es un solo trozo.
  await page.route('**/modelo/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  await expect(page.getByText(/^Descargando la calidad Rápido/)).toBeVisible();
  await page
    .getByRole('button', { name: /^Calidad: / })
    .filter({ visible: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^Normal/ }).check();
  await dialog.getByRole('button', { name: 'Usar esta calidad' }).click();
  await expect(page.getByText(/^Descargando la calidad Normal/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
});

// Sin conexión con la calidad guardada (#53, "listo cuando"): la página y el
// motor salen del service worker; el modelo, de OPFS.
test('removes a background offline with Rápido saved', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  await question(page)
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
  await expect.poll(() => storedChunks(page)).not.toEqual([]);
  await page.evaluate(() => navigator.serviceWorker.ready);

  await context.setOffline(true);
  await page.reload();
  await removeBackground(page, 'Rápido');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('rejects a damaged chunk', async ({ page }) => {
  await page.route('**/modelo/**', async (route) => {
    const response = await route.fetch();
    const body = await response.body();
    body[100] = body[100]! ^ 0xff;
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  await choose(page, 'Rápido');
  await pick(page);
  // El mensaje real de `integrity-failed` (#52), con Reintentar.
  await expect(page.getByRole('alert')).toHaveText(
    'La descarga llegó dañada. Vuelve a intentarlo más tarde.',
    DONE,
  );
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  expect(await storedChunks(page)).toEqual([]);
});
