import { expect, test } from '@playwright/test';
import { installCspRecorder, readCspViolations } from './csp.ts';

// Prueba que el detector de violaciones de CSP no está ciego. Usa el `test`
// de Playwright y no el de fixtures.ts, porque aquí la violación es a
// propósito.

test('detects a blocked image', async ({ page }) => {
  await installCspRecorder(page);
  await page.goto('/');
  await page.evaluate(() => {
    // `.invalid` nunca resuelve: nada sale del equipo aunque la CSP fallara.
    const img = document.createElement('img');
    img.src = 'https://example.invalid/x.png';
    document.body.append(img);
  });
  await expect
    .poll(() => readCspViolations(page))
    .toContainEqual(
      expect.objectContaining({
        directive: 'img-src',
        blockedURI: expect.stringMatching(/^https:\/\/example\.invalid/),
      }),
    );
});

test('starts empty on a clean page', async ({ page }) => {
  await installCspRecorder(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await readCspViolations(page)).toEqual([]);
});
