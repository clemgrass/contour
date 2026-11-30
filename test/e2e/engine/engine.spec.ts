import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';

// El motor real contra el build de producción (dist/, puerto 4174): ORT con
// hilos, MODNet desde /modelo/ y OPFS (spec del #50; ADR 0015, 0016, 0018).
// Cada test tiene su propio contexto de navegador, así que OPFS empieza
// vacío. La revisión final de CSP (global-teardown.ts) cubre los workers.

const figure = {
  name: 'figura.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/figure.png'),
};
const DONE = { timeout: 60_000 };

async function removeBackground(page: Page) {
  await page.locator('main input[type="file"]').first().setInputFiles(figure);
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeVisible(
    DONE,
  );
}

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
  await removeBackground(page);
  // El worker del motor es un hilo; ORT crea los otros 3 desde su chunk.
  expect(workers.filter((url) => /\/assets\/ort\.wasm/.test(url))).toHaveLength(
    3,
  );
});

test('removes the background of a photo with the real model', async ({
  page,
}) => {
  const requests = modelRequests(page);
  await page.goto('/');
  // Producción abre con Rápido (decisión del usuario, 2026-11-30).
  await expect(page.getByRole('radio', { name: /Rápido/ })).toBeChecked();
  await removeBackground(page);
  expect(requests.length).toBeGreaterThan(0);
});

test('reuses the model stored in OPFS', async ({ page }) => {
  await page.goto('/');
  await removeBackground(page);
  expect(await storedChunks(page)).not.toEqual([]);
  await page.reload();
  const requests = modelRequests(page);
  await removeBackground(page);
  expect(requests).toEqual([]);
});

test('downloads again after OPFS is cleared', async ({ page }) => {
  await page.goto('/');
  await removeBackground(page);
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry('modelo', { recursive: true });
  });
  await page.reload();
  const requests = modelRequests(page);
  await removeBackground(page);
  expect(requests.length).toBeGreaterThan(0);
});

test('rejects a damaged chunk', async ({ page }) => {
  await page.route('**/modelo/**', async (route) => {
    const response = await route.fetch();
    const body = await response.body();
    body[100] = body[100]! ^ 0xff;
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  await page.locator('main input[type="file"]').first().setInputFiles(figure);
  // Hasta el #52 todo error del motor dice "Algo salió mal.".
  await expect(page.getByText('Algo salió mal.').first()).toBeVisible(DONE);
  expect(await storedChunks(page)).toEqual([]);
});
