import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import {
  closeAndCollectDialogs,
  failNextShare,
  installFakeShare,
  shareCalls,
} from './fake-share.ts';
import { expect, test } from './fixtures.ts';

// "Guardar PNG" de una foto en el celular: abre el menú de compartir, igual
// que "Guardar todo" (decisión del usuario, 2026-11-30). En el computador
// sigue "Descargar PNG" (result.spec.ts).

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};

async function ready(page: Page) {
  await page.goto('/');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await expect(page.getByRole('button', { name: 'Guardar PNG' })).toBeEnabled({
    timeout: 10_000,
  });
}

test.describe('mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'Solo en celular');
  test.beforeEach(async ({ page }) => installFakeShare(page));

  test('saves one photo through the share menu', async ({ page }) => {
    await ready(page);
    await page.getByRole('button', { name: 'Guardar PNG' }).click();
    await expect
      .poll(() => shareCalls(page))
      .toEqual([['retrato-sin-fondo.png']]);
    // Guardada: salir no avisa.
    expect(await closeAndCollectDialogs(page)).toEqual([]);
  });

  test('closing the menu leaves the photo unsaved', async ({ page }) => {
    await ready(page);
    await failNextShare(page, 'AbortError');
    await page.getByRole('button', { name: 'Guardar PNG' }).click();
    await expect.poll(() => shareCalls(page)).toHaveLength(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(await closeAndCollectDialogs(page)).toEqual(['beforeunload']);
  });

  test('a share error offers the download', async ({ page }) => {
    await ready(page);
    await failNextShare(page, 'NotAllowedError');
    await page.getByRole('button', { name: 'Guardar PNG' }).click();
    await expect(page.getByRole('alert')).toHaveText('No se pudo compartir.');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PNG' }).click();
    expect((await download).suggestedFilename()).toBe('retrato-sin-fondo.png');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
});
