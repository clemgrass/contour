import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Cambiar la calidad con fotos cargadas y "Rehacer con…", con FakeSegmenter
// (docs/specs/2026-12-02-cambiar-calidad.md). En el computador y en el
// celular viene elegida Normal.

const buffer = readFileSync('test/fixtures/photos/photo.png');
const photos = (...names: string[]) =>
  names.map((name) => ({ name, mimeType: 'image/png', buffer }));

// El chip visible: el de la barra en escritorio, el del contenido en el
// celular.
const chip = (page: Page) =>
  page.getByRole('button', { name: /^Calidad: / }).filter({ visible: true });
const dialog = (page: Page) => page.getByRole('dialog');
// Con ?fake=slow, la descarga simulada y cada foto tardan varios segundos.
const done = (page: Page) =>
  expect(
    page.getByRole('button', { name: /^(Descargar|Guardar) PNG$/ }),
  ).toBeEnabled({ timeout: 20_000 });

async function start(page: Page, path: string, ...names: string[]) {
  await page.goto(path);
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles(photos(...names));
}

async function choose(page: Page, quality: string, button: string) {
  await dialog(page)
    .getByRole('radio', { name: new RegExp(`^${quality}`) })
    .check();
  await dialog(page).getByRole('button', { name: button, exact: true }).click();
  await expect(dialog(page)).toBeHidden();
}

async function noAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
}

test('the chip opens the quality dialog and Escape returns focus', async ({
  page,
}) => {
  await start(page, '/?fake=slow', 'retrato.png');
  await expect(chip(page)).toHaveText('Calidad: Normal');
  await chip(page).click();
  await expect(page.getByRole('dialog', { name: 'Calidad' })).toBeVisible();
  await expect(
    dialog(page).getByRole('radio', { name: /^Normal/ }),
  ).toBeChecked();
  await noAxeViolations(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(chip(page)).toBeFocused();
});

test('the desktop panel opens under the chip', async ({ page, isMobile }) => {
  test.skip(isMobile, 'En el celular es una hoja inferior');
  await start(page, '/?fake=slow', 'retrato.png');
  await chip(page).click();
  const panel = await dialog(page).boundingBox();
  const button = await chip(page).boundingBox();
  if (!panel || !button) throw new Error('Sin cajas');
  // El panel queda bajo el chip: sin pasarse de la barra por la derecha.
  expect(panel.y).toBeGreaterThanOrEqual(button.y + button.height);
  expect(panel.x).toBeLessThanOrEqual(button.x);
  expect(panel.x + panel.width).toBeLessThanOrEqual(1280 - 56 + 1);
});

test('changing the quality restarts the photo in progress', async ({
  page,
  isMobile,
}) => {
  await start(page, '/?fake=slow', 'a.png', 'b.png');
  // En el celular se ve la lista: se abre la primera para ver sus pasos.
  if (isMobile) await page.getByRole('button', { name: /^a\.png/ }).click();
  await expect(page.getByText(/^Descargando la calidad Normal/)).toBeVisible();
  await chip(page).click();
  await choose(page, 'Rápido', 'Usar esta calidad');
  await expect(chip(page)).toHaveText('Calidad: Rápido');
  await expect(page.getByText(/^Descargando la calidad Rápido/)).toBeVisible();
  await done(page);
  if (isMobile) await page.getByRole('button', { name: 'Lote' }).click();
  await expect(page.getByText('2 de 2 listas')).toBeVisible({
    timeout: 15_000,
  });
});

test('redo with another quality keeps the background', async ({ page }) => {
  await start(page, '/', 'retrato.png');
  await done(page);
  await page.getByRole('radio', { name: 'Blanco' }).check();
  await page.getByRole('button', { name: 'Rehacer con…' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Rehacer “retrato.png” con…' }),
  ).toBeVisible();
  // La calidad de la foto viene marcada, y con ella no se puede rehacer.
  await expect(
    dialog(page).getByRole('button', { name: 'Rehacer', exact: true }),
  ).toBeDisabled();
  await noAxeViolations(page);
  await choose(page, 'Máximo detalle', 'Rehacer');
  await done(page);
  await expect(page.getByRole('radio', { name: 'Blanco' })).toBeChecked();
  // La calidad del lote no cambia.
  await expect(chip(page)).toHaveText('Calidad: Normal');
});

// Revisión final: en escritorio la foto rehecha sigue a la vista aunque pase
// al final de la cola, y el foco queda en ella (WCAG 2.4.3).
test('redo keeps the photo shown and focused on desktop', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'La columna de escritorio');
  await start(page, '/', 'a.png', 'b.png');
  await expect(page.getByText('2 de 2 listas')).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: 'Rehacer con…' }).click();
  await choose(page, 'Rápido', 'Rehacer');
  const heading = page.getByRole('heading', { level: 1, name: 'a.png' });
  await expect(heading).toBeAttached();
  await expect(heading).toBeFocused();
  await done(page);
  await expect(heading).toBeAttached();
});

test('redo from no-subject keeps the focus on the photo', async ({ page }) => {
  await start(page, '/?fake=empty-normal', 'retrato.png');
  await page
    .getByRole('button', { name: 'Rehacer con otra calidad' })
    .click({ timeout: 15_000 });
  await choose(page, 'Rápido', 'Rehacer');
  await expect(
    page.getByRole('heading', { level: 1, name: 'retrato.png' }),
  ).toBeFocused();
});

// Revisión final: entre 768 y 1023 px el chip de la lista está oculto, y el
// resumen vuelve a su lugar, a la derecha.
test('the batch summary stays on the right at tablet width', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Cambia el ancho de una ventana de escritorio');
  await page.setViewportSize({ width: 900, height: 800 });
  await start(page, '/?fake=slow', 'a.png', 'b.png');
  const list = page.getByRole('complementary', { name: 'Lote' });
  const summary = list.getByText(/de 2 listas/);
  await expect(summary).toBeVisible();
  const box = await summary.boundingBox();
  const outer = await list.boundingBox();
  if (!box || !outer) throw new Error('Sin cajas');
  expect(box.x + box.width).toBeGreaterThan(outer.x + outer.width - 40);
});

test('redo from no-subject with Rápido', async ({ page }) => {
  await start(page, '/?fake=empty-normal', 'retrato.png');
  await expect(
    page.getByText(
      'No encontramos un sujeto claro en esta foto. Prueba con otra calidad.',
    ),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Rehacer con otra calidad' }).click();
  await choose(page, 'Rápido', 'Rehacer');
  await done(page);
});

test('redo the open photo keeps it open on the phone', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'Solo en celular');
  await start(page, '/', 'a.png', 'b.png');
  await expect(page.getByText('2 de 2 listas')).toBeVisible({
    timeout: 15_000,
  });
  await page.getByRole('button', { name: /^a\.png/ }).click();
  await page.getByRole('button', { name: 'Rehacer con…' }).click();
  await choose(page, 'Rápido', 'Rehacer');
  // Sigue en la vista de la foto: no vuelve a la lista.
  await expect(page.getByRole('heading', { name: 'Lote' })).toHaveCount(0);
  await done(page);
});
