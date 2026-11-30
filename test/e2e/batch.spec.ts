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
    await expect(column(page).getByText('3 de 3 listas')).toBeVisible({
      timeout: 20_000,
    });
  });

  test('opens another photo from the column', async ({ page }) => {
    await start(page, '/', 'a.png', 'b.png', 'c.png');
    await expect(column(page).getByText('3 de 3 listas')).toBeVisible();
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
    await expect(column(page).getByText('2 de 2 listas')).toBeVisible();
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
    await expect(column(page).getByText('3 de 3 listas')).toBeVisible();
    await page.getByRole('button', { name: 'Quitar' }).click();
    await expect(column(page).getByRole('listitem')).toHaveCount(2);
    await expect(column(page).getByText('2 de 2 listas')).toBeVisible();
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
