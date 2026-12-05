import { readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Usar Contour sin conexión, con FakeSegmenter (#53,
// docs/specs/2026-12-03-sin-conexion.md): el service worker se registra solo
// con "Guardar" y se borra con cualquier otra respuesta.

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const prompt = (page: Page) =>
  page.getByRole('region', { name: 'Guardar la calidad' });

// Procesa una foto con la descarga lenta del fake, para que aparezca la
// pregunta, y la responde.
async function answer(page: Page, choice: 'Guardar' | 'No guardar') {
  await page.goto('/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await prompt(page).getByRole('button', { name: choice, exact: true }).click();
}

// Los registros y los cachés de Contour de esta página.
const offlineState = (page: Page) =>
  page.evaluate(async () => ({
    registrations: (await navigator.serviceWorker.getRegistrations()).length,
    caches: (await caches.keys()).filter((name) =>
      name.startsWith('contour-offline-'),
    ),
  }));

// Lo que quedó en el caché de Contour, como rutas.
const savedPaths = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const [name] = (await caches.keys()).filter((key) =>
      key.startsWith('contour-offline-'),
    );
    if (!name) return [];
    const requests = await (await caches.open(name)).keys();
    return requests.map((request) => new URL(request.url).pathname);
  });

test('does not register without Guardar', async ({ page }) => {
  await answer(page, 'No guardar');
  await expect(prompt(page)).toHaveCount(0);
  expect(await offlineState(page)).toEqual({ registrations: 0, caches: [] });
});

test('registers and saves the list with Guardar', async ({ page }) => {
  await answer(page, 'Guardar');
  const paths = await savedPaths(page);
  expect(paths).toEqual(expect.arrayContaining(['/', '/en/', '/theme.js']));
  expect(paths.some((path) => /^\/assets\/.+\.js$/.test(path))).toBe(true);
  expect(paths.some((path) => path.startsWith('/modelo/'))).toBe(false);
});

test('forgets everything when another tab answers No guardar', async ({
  page,
  context,
}) => {
  await answer(page, 'Guardar');
  await savedPaths(page);
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  await expect
    .poll(() => offlineState(page))
    .toEqual({ registrations: 0, caches: [] });
});

test('mentions offline use in the question', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  // Texto de la ADR 0026.
  await expect(prompt(page)).toContainText(
    'y podrás usar Contour sin conexión. Si no, se descarga en cada visita.',
  );
});

// Sin conexión de verdad. Control: sin "Guardar", la misma recarga sin red
// falla; así los tests de abajo no pasan por la razón equivocada.
test.describe('offline', () => {
  test('without Guardar, an offline reload fails', async ({
    page,
    context,
  }) => {
    await answer(page, 'No guardar');
    await context.setOffline(true);
    await expect(page.goto('/')).rejects.toThrow(/ERR_INTERNET_DISCONNECTED/);
    // Una página normal otra vez, para que el fixture lea la CSP.
    await context.setOffline(false);
    await page.goto('/');
  });

  test('cuts the network of the service worker too', async ({
    page,
    context,
  }) => {
    await answer(page, 'Guardar');
    await savedPaths(page);
    await context.setOffline(true);
    const [worker] = context.serviceWorkers();
    expect(worker?.url()).toMatch(/\/sw\.js$/);
    expect(
      await worker?.evaluate(() =>
        fetch('/version.json').then(
          () => 'red',
          () => 'sin red',
        ),
      ),
    ).toBe('sin red');
  });

  test('loads offline in both languages, isolated', async ({
    page,
    context,
  }) => {
    await answer(page, 'Guardar');
    await savedPaths(page);
    // Con un tema guardado, `/theme.js` lo pone en <html> antes de pintar.
    await page.evaluate(() => localStorage.setItem('contour:theme', 'dark'));
    await context.setOffline(true);
    // El HTML del prerender se ve aunque falle el JS: ninguna petición puede
    // fallar.
    const failed: string[] = [];
    page.on('requestfailed', (request) => failed.push(request.url()));
    for (const [path, heading] of [
      ['/', 'Quita el fondo'],
      ['/en/', 'Remove the background'],
    ] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toContainText(
        heading,
      );
      expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
      // `/theme.js` cargó sin conexión y corrió.
      expect(
        await page.evaluate(() => document.documentElement.dataset.theme),
      ).toBe('dark');
    }
    expect(failed).toEqual([]);
  });

  // Con señal débil: la red no responde en 3 s y sale la copia guardada.
  test('uses the saved page when the network hangs for 3 s', async ({
    page,
    context,
  }) => {
    await answer(page, 'Guardar');
    await savedPaths(page);
    let held = 0;
    // Todo el sitio menos `/assets/`: también `/theme.js`, que bloquea el
    // pintado y no puede sumar otros 3 s (revisión final).
    await context.route(
      /^http:\/\/localhost:4173\/(?!assets\/)/,
      async (route) => {
        held += 1;
        await new Promise((resolve) => setTimeout(resolve, 10_000));
        await route.continue().catch(() => {});
      },
    );
    const start = Date.now();
    await page.goto('/');
    const elapsed = Date.now() - start;
    // La ruta vio la petición del service worker: la red de verdad quedó
    // retenida.
    expect(held).toBeGreaterThan(0);
    expect(elapsed).toBeGreaterThanOrEqual(3_000);
    expect(elapsed).toBeLessThan(6_000);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  // Dos deploys con una pestaña abierta. Playwright no ve la petición con que
  // el navegador busca un `sw.js` nuevo, así que el test lo reescribe en el
  // build de pruebas, con el mismo largo (`vite preview` guarda el tamaño al
  // partir), y lo deja como estaba al final. Solo en escritorio: los dos
  // proyectos corren en paralelo y comparten el archivo.
  test('keeps the old worker while its tab is open, without piling caches', async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(isMobile, 'Reescribe sw.js: un solo proyecto a la vez.');
    const file = 'node_modules/.contour-e2e/sw.js';
    const original = readFileSync(file, 'utf8');
    const [name] = original.match(/contour-offline-[0-9a-f]{12}/) ?? [];
    expect(name).toBeDefined();
    const deploy = (hex: string) =>
      writeFileSync(file, original.replaceAll(name!, `contour-offline-${hex}`));
    const update = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration?.update();
        // Espera a que el nuevo termine de instalarse.
        while (registration?.installing) {
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
        return registration?.waiting !== null;
      });
    try {
      await answer(page, 'Guardar');
      await savedPaths(page);
      // Una visita controlada por el viejo: la página que eligió "Guardar"
      // no lo está (sin `clients.claim`).
      await page.reload();
      expect(
        await page.evaluate(() => navigator.serviceWorker.controller !== null),
      ).toBe(true);

      deploy('bbbbbbbbbbbb');
      expect(await update()).toBe(true);
      deploy('cccccccccccc');
      expect(await update()).toBe(true);
      // El que esperaba (b) se borró; el del activo sigue.
      // Las dos listas ordenadas: el nombre real es un hash, y puede quedar
      // antes o después de "ccc…".
      expect((await offlineState(page)).caches.sort()).toEqual(
        [name, 'contour-offline-cccccccccccc'].sort(),
      );
      // Recargar no basta para activar el nuevo.
      await page.reload();
      expect(
        await page.evaluate(
          async () =>
            (await navigator.serviceWorker.getRegistration())?.waiting !== null,
        ),
      ).toBe(true);

      // Sin pestañas de Contour, el nuevo se activa y borra el caché viejo.
      // Si la pestaña nueva navega antes de que se active, la controla el
      // viejo y el nuevo sigue esperando (lo correcto). Así que se espera la
      // activación, vista por CDP desde una pestaña en blanco.
      const next = await context.newPage();
      const cdp = await context.newCDPSession(next);
      const activated = new Promise<void>((resolve) => {
        let newest = -1;
        cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
          for (const version of versions) {
            newest = Math.max(newest, Number(version.versionId));
          }
          const done = versions.some(
            (version) =>
              Number(version.versionId) === newest &&
              version.status === 'activated',
          );
          if (done) resolve();
        });
      });
      await cdp.send('ServiceWorker.enable');
      await page.close();
      await activated;
      await next.goto('/');
      await expect
        .poll(async () => (await offlineState(next)).caches)
        .toEqual(['contour-offline-cccccccccccc']);
    } finally {
      writeFileSync(file, original);
    }
  });

  test('removes a background offline, with a query string', async ({
    page,
    context,
  }) => {
    await answer(page, 'Guardar');
    await savedPaths(page);
    await context.setOffline(true);
    // `?fake=stored`: el fake tiene las calidades guardadas, como OPFS.
    await page.goto('/?fake=stored');
    await page.locator('main input[type="file"]').first().setInputFiles(photo);
    await expect(
      page.getByRole('button', { name: /^(Descargar|Guardar) PNG$/ }),
    ).toBeEnabled({ timeout: 15_000 });
  });
});
