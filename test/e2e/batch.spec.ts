import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Lote de fotos en el build de pruebas, con FakeSegmenter
// (docs/specs/2026-11-30-lote.md).

const buffer = readFileSync('test/fixtures/photos/photo.png');
const photos = (...names: string[]) =>
  names.map((name) => ({ name, mimeType: 'image/png', buffer }));

const emptyChooser = (page: Page) => page.locator('main input[type="file"]');
const column = (page: Page) =>
  page.getByRole('complementary', { name: 'Lote' });
const row = (page: Page, name: string) =>
  page.getByRole('button', {
    name: new RegExp(`^${name.replace('.', '\\.')}`),
  });

// Procesar es real (composición y corrección del halo en el worker): cada
// foto tarda hasta ~2 s con varios navegadores en paralelo. Con `?fake=slow`
// la primera tarda además ~6 s (descarga simulada) y cada una ~3 s más. La
// espera se calcula con eso, no con los 5 s por defecto.
async function allReady(page: Page, total: number, slow = false) {
  const perPhoto = slow ? 6_000 : 3_000;
  await expect(
    column(page).getByText(`${total} de ${total} listas`),
  ).toBeVisible({ timeout: 5_000 + (slow ? 6_000 : 0) + total * perPhoto });
}

async function start(page: Page, path: string, ...names: string[]) {
  await page.goto(path);
  await emptyChooser(page)
    .first()
    .setInputFiles(photos(...names));
}

test.describe('desktop', () => {
  // Solo en el proyecto de escritorio (1280 px de Desktop Chrome).
  test.skip(({ isMobile }) => isMobile, 'Solo en escritorio');

  test('shows the batch column with a summary', async ({ page }) => {
    await start(page, '/?fake=slow', 'a.png', 'b.png', 'c.png');
    await expect(column(page)).toBeVisible();
    await expect(column(page).getByText('0 de 3 listas')).toBeVisible();
    await expect(column(page).getByRole('listitem')).toHaveCount(3);
    await expect(row(page, 'b.png')).toContainText('En cola');
    await expect(row(page, 'b.png')).toContainText('1');
    await expect(row(page, 'c.png')).toContainText('2');
    await allReady(page, 3, true);
  });

  test('opens another photo from the column', async ({ page }) => {
    await start(page, '/', 'a.png', 'b.png', 'c.png');
    await allReady(page, 3);
    await expect(row(page, 'a.png')).toHaveAttribute('aria-current', 'true');
    await row(page, 'c.png').click();
    await expect(row(page, 'c.png')).toHaveAttribute('aria-current', 'true');
    await expect(row(page, 'a.png')).not.toHaveAttribute('aria-current');
    await expect(page.getByRole('heading', { name: 'c.png' })).toBeAttached();
    // Elegir en la columna no agrega pasos al historial.
    expect(await page.evaluate(() => history.length)).toBe(2);
  });

  test('adds photos while the batch runs', async ({ page }) => {
    await start(page, '/?fake=slow', 'a.png', 'b.png');
    await column(page)
      .locator('input[type="file"]')
      .setInputFiles(photos('d.png'));
    await expect(column(page).getByRole('listitem')).toHaveCount(3);
    await expect(column(page).getByRole('listitem').last()).toContainText(
      'd.png',
    );
    await expect(column(page).getByText('0 de 3 listas')).toBeVisible();
  });

  test('changes the background of every ready photo', async ({ page }) => {
    await start(page, '/', 'a.png', 'b.png');
    await allReady(page, 2);
    await page.getByRole('radio', { name: 'Blanco' }).check();
    const after = page.locator('[data-background]');
    await expect(after).toHaveAttribute('data-background', '#ffffff');
    await row(page, 'b.png').click();
    await expect(page.getByRole('heading', { name: 'b.png' })).toBeAttached();
    await expect(after).toHaveAttribute('data-background', '#ffffff');
    await expect(page.getByRole('radio', { name: 'Blanco' })).toBeChecked();
    await expect(
      page.getByRole('button', { name: 'Descargar PNG' }),
    ).toBeEnabled();
  });

  test('removing photos updates the list and the last one empties it', async ({
    page,
  }) => {
    await start(page, '/', 'a.png', 'b.png', 'c.png');
    await allReady(page, 3);
    await page.getByRole('button', { name: 'Quitar' }).click();
    await expect(column(page).getByRole('listitem')).toHaveCount(2);
    await allReady(page, 2);
    await expect(row(page, 'a.png')).toHaveCount(0);
    await page.getByRole('button', { name: 'Quitar' }).click();
    // Con una sola foto no hay columna y el botón vuelve a ser el de siempre.
    await expect(column(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
    await expect(
      page.getByRole('heading', { name: 'Quita el fondo de tus fotos.' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Elegir fotos' }),
    ).toBeFocused();
  });

  test('a single photo shows no batch column', async ({ page }) => {
    await start(page, '/', 'a.png');
    await expect(
      page.getByRole('button', { name: 'Descargar PNG' }),
    ).toBeEnabled();
    await expect(column(page)).toHaveCount(0);
  });

  test('has no accessibility violations with the batch', async ({ page }) => {
    await start(page, '/?fake=slow', 'a.png', 'b.png', 'c.png');
    await expect(column(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('mobile', () => {
  // Solo en el proyecto de celular (Pixel 7, 412 px).
  test.skip(({ isMobile }) => !isMobile, 'Solo en celular');

  // En `main`: la barra o el aviso de idioma podrían sumar listas.
  const list = (page: Page) => page.getByRole('main').getByRole('list');
  const back = (page: Page) => page.getByRole('button', { name: 'Lote' });

  // Sin tarjeta dentro de tarjeta: la pregunta va después del lote, como
  // en escritorio (auditoría visual, V7).
  test('the save prompt sits outside the batch card', async ({ page }) => {
    await start(page, '/?fake=slow', 'a.png', 'b.png');
    const prompt = page.getByRole('region', { name: 'Guardar la calidad' });
    await expect(prompt).toBeVisible();
    await expect(column(page)).toBeVisible();
    await expect(
      column(page).getByRole('region', { name: 'Guardar la calidad' }),
    ).toHaveCount(0);
    const card = await column(page).boundingBox();
    const box = await prompt.boundingBox();
    if (!card || !box) throw new Error('Sin cajas');
    expect(box.y).toBeGreaterThanOrEqual(card.y + card.height);
  });

  test('shows the list first and opens a photo', async ({ page }) => {
    await start(page, '/', 'a.png', 'b.png', 'c.png');
    await allReady(page, 3);
    await expect(page.getByRole('heading', { name: 'b.png' })).toHaveCount(0);
    await row(page, 'b.png').click();
    await expect(page.getByRole('heading', { name: 'b.png' })).toBeAttached();
    await expect(column(page)).toHaveCount(0);
    await expect(back(page)).toBeVisible();
  });

  test('back returns to the list', async ({ page }) => {
    await start(page, '/', 'a.png', 'b.png');
    await allReady(page, 2);
    await row(page, 'b.png').click();
    await page.goBack();
    await expect(list(page)).toBeVisible();
    await expect(row(page, 'b.png')).toBeFocused();
    // El enlace "Lote" hace lo mismo.
    await row(page, 'a.png').click();
    await back(page).click();
    await expect(list(page)).toBeVisible();
    await expect(row(page, 'a.png')).toBeFocused();
    expect(await page.evaluate(() => history.state as unknown)).toBeNull();
  });

  test('back after removing the open photo shows the list', async ({
    page,
  }) => {
    await start(page, '/', 'a.png', 'b.png', 'c.png');
    await allReady(page, 3);
    await row(page, 'b.png').click();
    await page.getByRole('button', { name: 'Quitar' }).click();
    await expect(column(page).getByRole('listitem')).toHaveCount(2);
    // No queda un paso del historial que lleve a una foto que ya no está.
    await expect
      .poll(() => page.evaluate(() => history.state as unknown))
      .toBeNull();
    await row(page, 'c.png').click();
    await page.goBack();
    await expect(column(page).getByRole('listitem')).toHaveCount(2);
  });

  // Un paso del historial de antes de recargar no abre otra foto: los ids
  // vuelven a empezar con cada carga (revisión final).
  test('ignores history from before a reload', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await start(page, '/', 'a.png', 'b.png');
    await allReady(page, 2);
    await row(page, 'b.png').click();
    await page.reload();
    await emptyChooser(page)
      .first()
      .setInputFiles(photos('x.png', 'y.png', 'z.png'));
    await allReady(page, 3);
    await row(page, 'x.png').click();
    await back(page).click();
    await expect(column(page).getByRole('listitem')).toHaveCount(3);
    await expect(page.getByRole('heading', { name: 'y.png' })).toHaveCount(0);
  });

  test('the first photo stays open when a second one arrives', async ({
    page,
  }) => {
    await start(page, '/', 'a.png');
    await expect(
      page.getByRole('button', { name: 'Descargar PNG' }),
    ).toBeEnabled();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Agregar fotos' }).click();
    await (await chooser).setFiles(photos('b.png'));
    await expect(back(page)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'a.png' })).toBeAttached();
    await page.goBack();
    await expect(column(page).getByRole('listitem')).toHaveCount(2);
  });
});

test('keeps the open photo when the window gets narrow', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Cambia el ancho de una ventana de escritorio');
  await start(page, '/', 'a.png', 'b.png', 'c.png');
  await allReady(page, 3);
  await row(page, 'c.png').click();
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(page.getByRole('heading', { name: 'c.png' })).toBeAttached();
  await expect(column(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Lote' }).click();
  await expect(column(page).getByRole('listitem')).toHaveCount(3);
});

// INP ≤ 200 ms durante un lote: test/e2e/timing/inp.spec.ts, que corre sin
// otros navegadores en paralelo.

// El aviso al salir cuenta todo el lote: también las fotos en cola, y no
// solo la que se ve (spec de la app, "Salir de la página").
test('warns before leaving while photos wait in the queue', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'La columna deja descargar la que se ve');
  await start(page, '/', 'a.png', 'b.png');
  await allReady(page, 2);
  // Se descarga la que se ve; la otra sigue sin descargar.
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar PNG' }).click();
  await download;
  await column(page)
    .locator('input[type="file"]')
    .setInputFiles(photos('c.png'));
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.accept();
  });
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;
  expect(dialogs).toEqual(['beforeunload']);
});
