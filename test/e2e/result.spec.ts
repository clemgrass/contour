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

// Procesar es real (composición y corrección del halo en un worker): con la
// suite completa en paralelo, una foto supera los 5 s por defecto. Como en
// batch.spec.ts y save-model.spec.ts, la espera se calcula con eso.
async function ready(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toBeEnabled(
    { timeout: 15_000 },
  );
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

test('chooses another color and shows it on its swatch', async ({ page }) => {
  await ready(page);
  // Un solo control a la vista para "Otro color": el selector nativo, oculto.
  await expect(page.getByRole('button', { name: 'Otro color' })).toBeVisible();
  const picker = await page.locator('input[type="color"]').boundingBox();
  expect(picker?.width ?? 0).toBeLessThanOrEqual(1);
  await page.locator('input[type="color"]').fill('#ff8800');
  const chosen = page.getByRole('radio', { name: 'Otro color: #ff8800' });
  await expect(chosen).toBeChecked();
  await expect(page.locator('[data-background]')).toHaveAttribute(
    'data-background',
    '#ff8800',
  );
  // La muestra se ve del color elegido.
  await expect(chosen.locator('xpath=following-sibling::span[1]')).toHaveCSS(
    'background-color',
    'rgb(255, 136, 0)',
  );
});

test('does not pick a color when arrowing through the swatches', async ({
  page,
}) => {
  await ready(page);
  await page.getByRole('radio', { name: 'Gris claro' }).check();
  await page.getByRole('radio', { name: 'Gris claro' }).focus();
  await page.keyboard.press('ArrowRight');
  // Sin un color elegido antes, la flecha vuelve al principio del grupo.
  await expect(page.getByRole('radio', { name: 'Transparente' })).toBeChecked();
  await expect(page.locator('[data-background]')).toHaveAttribute(
    'data-background',
    'transparent',
  );
});

test('fits the comparison to a portrait photo', async ({ page }) => {
  await page.goto('/');
  // Una foto vertical de 300 × 400, hecha en la página.
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(300, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin canvas 2D');
    context.fillStyle = '#2c3e50';
    context.fillRect(0, 0, 300, 400);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: 'vertical.png',
    mimeType: 'image/png',
    buffer: Buffer.from(bytes),
  });
  await expect(
    page.getByRole('button', { name: 'Descargar PNG' }),
  ).toBeEnabled();
  // El ancho que de verdad ocupa la imagen dibujada (con `object-fit` el
  // elemento puede ser más ancho que ella) contra el de la capa del después.
  const widths = await page.locator('[data-background]').evaluate((layer) => {
    const canvas = layer.querySelector('canvas');
    if (!canvas) throw new Error('Sin canvas');
    const box = canvas.getBoundingClientRect();
    const drawn = Math.min(
      box.width,
      box.height * (canvas.width / canvas.height),
    );
    return { layer: layer.getBoundingClientRect().width, drawn };
  });
  // Sin franjas: la capa mide lo mismo que la foto.
  expect(Math.abs(widths.layer - widths.drawn)).toBeLessThan(2);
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
