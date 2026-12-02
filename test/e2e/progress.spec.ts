import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Progreso del motor con FakeSegmenter (52b,
// docs/specs/2026-12-02-progreso-motor.md).

const buffer = readFileSync('test/fixtures/photos/photo.png');
const photos = (...names: string[]) =>
  names.map((name) => ({ name, mimeType: 'image/png', buffer }));

const pick = (page: Page, ...names: string[]) =>
  page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles(photos(...names));

const result = (page: Page) =>
  expect(
    page.getByRole('button', { name: /^(Descargar|Guardar) PNG$/ }),
  ).toBeEnabled({ timeout: 15_000 });

// El fake marca en `<html>` las calidades que dejó listas.
const prepared = (page: Page) =>
  expect(page.locator('html')).toHaveAttribute('data-fake-ready', /\w/);

test('shows Opening photo while the photo opens', async ({ page }) => {
  await page.goto('/?fake=slow-open');
  await pick(page, 'a.png', 'b.png');
  await expect(page.getByText('Abriendo la foto…').first()).toBeVisible();
});

test('shows the measured time in the quality dialog', async ({ page }) => {
  await page.goto('/');
  await pick(page, 'a.png');
  await result(page);
  await page
    .getByRole('button', { name: /^Calidad: / })
    .filter({ visible: true })
    .click();
  // Solo la calidad medida dice "aquí".
  await expect(
    page.getByRole('dialog').getByText(/^(1 s aprox\.|unos \d+ s) aquí$/),
  ).toHaveCount(1);
});

test('prepares a saved quality when the picker opens', async ({ page }) => {
  await page.goto('/?fake=stored');
  // Sin elegir ninguna foto: abrir el selector ya prepara.
  await page.getByRole('button', { name: 'Elegir fotos' }).click();
  await prepared(page);
});

test('prepares a saved quality when files are dragged', async ({ page }) => {
  await page.goto('/?fake=stored');
  const transfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(['x'], 'arrastrada.png', { type: 'image/png' }),
    );
    return transfer;
  });
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: transfer });
  await prepared(page);
});
