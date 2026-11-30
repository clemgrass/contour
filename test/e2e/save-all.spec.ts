import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { crc32 } from '../../src/image/crc32.ts';
import { readZip } from '../zip-reader.ts';
import { expect, test } from './fixtures.ts';

// "Guardar todo" en el build de pruebas (docs/specs/2026-11-30-guardar-todo.md).
// Chromium headless en Linux no tiene Web Share: en el celular se instala un
// navigator.share falso que anota cada llamada y puede fallar a pedido.

const buffer = readFileSync('test/fixtures/photos/photo.png');
const photos = (...names: string[]) =>
  names.map((name) => ({ name, mimeType: 'image/png', buffer }));
const many = (count: number) =>
  Array.from({ length: count }, (_, i) => `foto${i + 1}.png`);
const column = (page: Page) =>
  page.getByRole('complementary', { name: 'Lote' });
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

async function ready(page: Page, path: string, names: string[]) {
  await page.goto(path);
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles(photos(...names));
  await expect(
    column(page).getByText(`${names.length} de ${names.length} listas`),
  ).toBeVisible({ timeout: 5_000 + names.length * 3_000 });
}

async function installFakeShare(page: Page) {
  await page.addInitScript(() => {
    const state = { calls: [] as string[][], failWith: null as string | null };
    Object.assign(window, { shareState: state });
    Object.assign(navigator, {
      canShare: () => true,
      share: (data: { files: File[] }) => {
        state.calls.push(data.files.map((file) => file.name));
        const failure = state.failWith;
        state.failWith = null;
        return failure
          ? Promise.reject(new DOMException('fake', failure))
          : Promise.resolve();
      },
    });
  });
}

type ShareState = { calls: string[][]; failWith: string | null };
const shareCalls = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { shareState: ShareState }).shareState.calls,
  );
const failNextShare = (page: Page, name: string) =>
  page.evaluate((failure) => {
    (window as unknown as { shareState: ShareState }).shareState.failWith =
      failure;
  }, name);

async function closeAndCollectDialogs(page: Page) {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.accept();
  });
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;
  return dialogs;
}

test.describe('desktop', () => {
  test.skip(({ isMobile }) => isMobile, 'Solo en escritorio');

  test('downloads a ZIP with every ready photo', async ({ page }, testInfo) => {
    await ready(page, '/', ['a.png', 'b.png', 'a.png']);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Guardar 3 fotos' }).click();
    const file = await download;
    // Guardadas: las filas lo dicen y el botón no vuelve a guardarlas.
    await expect(column(page).getByText('Guardada')).toHaveCount(3);
    await expect(
      page.getByRole('button', { name: 'Todo guardado' }),
    ).toBeDisabled();
    expect(file.suggestedFilename()).toMatch(
      /^contour-\d{4}-\d{2}-\d{2}\.zip$/,
    );
    const path = testInfo.outputPath('lote.zip');
    await file.saveAs(path);
    const entries = readZip(new Uint8Array(readFileSync(path)));
    expect(entries.map((entry) => entry.name)).toEqual([
      'a-sin-fondo.png',
      'b-sin-fondo.png',
      'a-sin-fondo (2).png',
    ]);
    for (const entry of entries) {
      expect([...entry.data.subarray(0, 8)]).toEqual(PNG_SIGNATURE);
      expect(entry.crc).toBe(crc32(entry.data));
    }
  });

  test('does not warn before leaving after saving everything', async ({
    page,
  }) => {
    await ready(page, '/', ['a.png', 'b.png']);
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Guardar 2 fotos' }).click();
    await download;
    expect(await closeAndCollectDialogs(page)).toEqual([]);
  });

  test('has no accessibility violations with the save button', async ({
    page,
  }) => {
    await ready(page, '/', ['a.png', 'b.png']);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'Solo en celular');
  test.beforeEach(async ({ page }) => installFakeShare(page));

  test('shares 12 photos in two steps', async ({ page }) => {
    test.setTimeout(90_000);
    await ready(page, '/', many(12));
    // Las 10 del primer paso se ven seleccionadas antes de tocar.
    const next = column(page).getByText('En el próximo guardado');
    await expect(next).toHaveCount(10);
    await page
      .getByRole('button', { name: 'Guardar 10 fotos · 1 de 2' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Guardar 2 fotos · 2 de 2' }),
    ).toBeVisible();
    await expect(column(page).getByText('Guardada')).toHaveCount(10);
    await expect(next).toHaveCount(2);
    await page
      .getByRole('button', { name: 'Guardar 2 fotos · 2 de 2' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Todo guardado' }),
    ).toBeDisabled();
    await expect(column(page).getByText('Guardada')).toHaveCount(12);
    const calls = await shareCalls(page);
    expect(calls.map((names) => names.length)).toEqual([10, 2]);
    expect(calls[0]?.[0]).toBe('foto1-sin-fondo.png');
  });

  test('closing the menu keeps the step', async ({ page }) => {
    await ready(page, '/', many(3));
    await failNextShare(page, 'AbortError');
    await page.getByRole('button', { name: 'Guardar 3 fotos' }).click();
    await expect.poll(() => shareCalls(page)).toHaveLength(1);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(column(page).getByText('Guardada')).toHaveCount(0);
    await page.getByRole('button', { name: 'Guardar 3 fotos' }).click();
    const calls = await shareCalls(page);
    expect(calls[1]).toEqual(calls[0]);
  });

  test('a share error offers the ZIP', async ({ page }) => {
    await ready(page, '/', many(2));
    await failNextShare(page, 'NotAllowedError');
    await page.getByRole('button', { name: 'Guardar 2 fotos' }).click();
    await expect(page.getByRole('alert')).toHaveText('No se pudo compartir.');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar ZIP' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.zip$/);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('a new background restarts the sequence', async ({ page }) => {
    test.setTimeout(90_000);
    await ready(page, '/', many(12));
    await page
      .getByRole('button', { name: 'Guardar 10 fotos · 1 de 2' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Guardar 2 fotos · 2 de 2' }),
    ).toBeVisible();
    await page.getByRole('button', { name: /^foto1\.png/ }).click();
    await page.getByRole('radio', { name: 'Blanco' }).check();
    await page.getByRole('button', { name: 'Lote' }).click();
    // Otro fondo es otro PNG: vuelven a faltar las 12, cuando terminen de
    // recomponerse (como `ready`, el tiempo crece con las fotos).
    await expect(
      page.getByRole('button', { name: 'Guardar 10 fotos · 1 de 2' }),
    ).toBeVisible({ timeout: 5_000 + 12 * 3_000 });
  });

  test('has no accessibility violations with the save button', async ({
    page,
  }) => {
    await ready(page, '/', many(2));
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});
