import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Errores reales del motor, con FakeSegmenter (#52,
// docs/specs/2026-12-02-errores-motor.md). Cada fila de la tabla "Errores"
// que toca el motor tiene su prueba.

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

const chip = (page: Page) =>
  page.getByRole('button', { name: /^Calidad: / }).filter({ visible: true });

test('offline: pauses the queue, then resumes when back online', async ({
  page,
  context,
  isMobile,
}) => {
  await page.goto('/');
  await page.getByRole('radio', { name: /^Rápido/ }).check();
  await pick(page, 'a.png');
  await result(page);

  // Sin conexión, Normal no se puede bajar.
  await context.setOffline(true);
  await chip(page).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^Normal/ }).check();
  await dialog.getByRole('button', { name: 'Usar esta calidad' }).click();
  await pick(page, 'b.png', 'c.png');
  // En el celular la lista es otra pantalla.
  if (isMobile) await page.getByRole('button', { name: 'Lote' }).click();

  const list = page.getByRole('complementary', { name: 'Lote' });
  await expect(list.getByText('Sin conexión', { exact: true })).toBeVisible();
  await expect(list.getByText('En pausa', { exact: true })).toBeVisible();

  await context.setOffline(false);
  await expect(list.getByText('3 de 3 listas')).toBeVisible({
    timeout: 15_000,
  });
});

for (const [mode, message] of [
  ['download-failed', 'Se cortó la descarga. Retomamos donde quedó.'],
  [
    'integrity-failed',
    'La descarga llegó dañada. Vuelve a intentarlo más tarde.',
  ],
] as const) {
  test(`${mode}: shows the message and retries`, async ({ page }) => {
    await page.goto(`/?fake=${mode}`);
    await pick(page, 'retrato.png');
    await expect(page.getByRole('alert')).toHaveText(message);
    await page.getByRole('button', { name: 'Reintentar' }).click();
    await result(page);
  });
}

test('out-of-memory: redo with Fast', async ({ page }) => {
  await page.goto('/?fake=oom');
  await pick(page, 'retrato.png');
  await expect(page.getByRole('alert')).toHaveText(
    'Tu equipo se quedó sin memoria. Prueba con Rápido o cierra otras pestañas.',
  );
  await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
  await page.getByRole('button', { name: 'Rehacer con Rápido' }).click();
  await result(page);
});

test('storage-full: shows a note and keeps working', async ({ page }) => {
  await page.goto('/?fake=storage-full');
  await pick(page, 'retrato.png');
  await page
    .getByRole('region', { name: 'Guardar la calidad' })
    .getByRole('button', { name: 'Guardar', exact: true })
    .click();
  const note = page.getByRole('status').filter({
    hasText:
      'No hay espacio para guardar la calidad. Funcionará solo en esta visita.',
  });
  await expect(note).toBeVisible();
  await result(page);
  await note.getByRole('button', { name: 'Entendido' }).click();
  await expect(note).toBeHidden();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations on an engine error (${scheme})`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/?fake=download-failed');
    await pick(page, 'retrato.png');
    await expect(page.getByRole('alert')).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
