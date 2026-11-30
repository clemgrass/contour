import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// "¿Guardar la calidad?" y la máscara vacía, con FakeSegmenter (ADR 0023 y
// 0024; docs/specs/2026-11-30-normal-y-detalle.md).

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const prompt = (page: Page) =>
  page.getByRole('region', { name: 'Guardar la calidad' });
const done = (page: Page) =>
  expect(
    page.getByRole('button', { name: /^(Descargar|Guardar) PNG$/ }),
  ).toBeEnabled({ timeout: 15_000 });

async function pick(page: Page, path: string) {
  await page.goto(path);
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
}

test('asks while the first quality downloads, without blocking', async ({
  page,
}) => {
  await pick(page, '/?fake=slow');
  await expect(prompt(page)).toBeVisible();
  await expect(prompt(page)).toContainText('para tus próximas visitas');
  // Sin responder, el fondo se quita igual, y la pregunta sigue ahí.
  await done(page);
  await expect(prompt(page)).toBeVisible();
});

test('remembers No guardar after a reload', async ({ page }) => {
  await pick(page, '/?fake=slow');
  await prompt(page).getByRole('button', { name: 'No guardar' }).click();
  await expect(prompt(page)).toHaveCount(0);
  expect(
    await page.evaluate(() => localStorage.getItem('contour:save-model')),
  ).toBe('no');
  await pick(page, '/?fake=slow');
  await done(page);
  await expect(prompt(page)).toHaveCount(0);
});

test('shows the no-subject message without retry', async ({ page }) => {
  await pick(page, '/?fake=empty');
  await expect(page.getByRole('alert').first()).toHaveText(
    'No encontramos un sujeto claro en esta foto. Prueba con otra calidad.',
  );
  await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
});

test('has no accessibility violations with the question', async ({ page }) => {
  await pick(page, '/?fake=slow');
  await expect(prompt(page)).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
