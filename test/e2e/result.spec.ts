import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Resultado, fondo, descarga y aviso al salir, en el build de pruebas
// (docs/specs/2026-11-29-resultado-descarga.md).

const PHOTO = {
  name: 'photo.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};

async function ready(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(
    page.getByRole('button', { name: 'Descargar PNG' }),
  ).toBeEnabled();
}

const slider = (page: Page) =>
  page.getByRole('slider', { name: 'Comparar antes y después' });

test('shows before and after with the slider at 50', async ({ page }) => {
  await ready(page);
  await expect(slider(page)).toHaveValue('50');
  await expect(page.getByText('Antes', { exact: true })).toBeVisible();
  await expect(page.getByText('Después', { exact: true })).toBeVisible();
});

test('moves the slider with the keyboard', async ({ page }) => {
  await ready(page);
  await slider(page).focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider(page)).toHaveValue('51');
});

test('changes the background', async ({ page }) => {
  await ready(page);
  const after = page.locator('[data-background]');
  await expect(after).toHaveAttribute('data-background', 'transparent');
  await page.getByRole('radio', { name: 'Blanco' }).check();
  await expect(page.getByRole('radio', { name: 'Blanco' })).toBeChecked();
  await expect(after).toHaveAttribute('data-background', '#ffffff');
});

test('chooses another color from a single swatch', async ({ page }) => {
  await ready(page);
  // Un solo control para "Otro color": el selector nativo no se ve aparte.
  const picker = await page.locator('input[type="color"]').boundingBox();
  expect(picker?.width ?? 0).toBeLessThanOrEqual(1);
  await page.locator('input[type="color"]').fill('#ff8800');
  await expect(page.getByRole('radio', { name: 'Otro color' })).toBeChecked();
  await expect(page.locator('[data-background]')).toHaveAttribute(
    'data-background',
    '#ff8800',
  );
});

test('downloads the PNG, twice', async ({ page }) => {
  await ready(page);
  for (let i = 0; i < 2; i++) {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Descargar PNG' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('photo-sin-fondo.png');
    const bytes = readFileSync(await file.path());
    expect([...bytes.subarray(0, 8)]).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([
      600, 400,
    ]);
  }
});

// Chrome solo muestra el aviso si hubo un gesto en la página: un clic.
async function closeAndCollectDialogs(page: Page): Promise<string[]> {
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

test('warns before leaving with an unsaved photo', async ({ page }) => {
  await ready(page);
  await slider(page).click();
  expect(await closeAndCollectDialogs(page)).toEqual(['beforeunload']);
});

test('does not warn after downloading', async ({ page }) => {
  await ready(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar PNG' }).click();
  await download;
  expect(await closeAndCollectDialogs(page)).toEqual([]);
});

test('warns while processing', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(page.getByRole('progressbar')).toBeVisible();
  await page.getByRole('progressbar').click();
  expect(await closeAndCollectDialogs(page)).toEqual(['beforeunload']);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations on the result (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await ready(page);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

test('keeps the buttons clear of the language hint', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'en-US',
    viewport: { width: 390, height: 700 },
  });
  const page = await context.newPage();
  await ready(page);
  const hint = page.getByRole('complementary');
  await expect(hint).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const button = await page
    .getByRole('button', { name: 'Empezar de nuevo' })
    .boundingBox();
  const box = await hint.boundingBox();
  expect(button && box).toBeTruthy();
  if (button && box)
    expect(button.y + button.height).toBeLessThanOrEqual(box.y);
  await context.close();
});
