import { readFileSync } from 'node:fs';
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
  await expect(prompt(page)).toContainText(
    'También podrás usar Contour sin conexión.',
  );
});
