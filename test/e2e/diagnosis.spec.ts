import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { verticalShift } from './layout-shift.ts';

// "Copiar diagnóstico" y navegador no compatible (#78,
// docs/specs/2026-12-04-diagnostico.md), con FakeSegmenter.

const buffer = readFileSync('test/fixtures/photos/photo.png');
const pick = (page: Page) =>
  page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({ name: 'retrato.png', mimeType: 'image/png', buffer });

const details = (page: Page) =>
  page.getByRole('group').filter({ hasText: 'Ver diagnóstico' });
const text = (page: Page) => page.getByTestId('diagnosis-text');

async function failed(page: Page, mode: string) {
  await page.goto(`/?fake=${mode}`);
  await pick(page);
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 15_000 });
}

test('an unexpected error shows its diagnosis', async ({ page }) => {
  await failed(page, 'throw');
  await expect(page.getByRole('alert')).toHaveText('Algo salió mal.');
  const summary = page.getByText('Ver diagnóstico', { exact: true });
  await expect(summary).toBeVisible();
  await expect(text(page)).toBeHidden();
  await summary.click();
  const shown = await text(page).innerText();
  expect(shown).toMatch(/^version: [0-9a-f]{40}\n/);
  expect(shown).toContain('\nerror: unexpected\n');
  expect(shown).toContain('\nmessage: fake: segment threw\n');
  expect(shown).toContain(`\nphoto: 600x400, ${buffer.length} bytes`);
  expect(shown).toContain('\nquality: ');
  expect(shown).not.toContain('retrato');
  await expect(details(page)).toBeVisible();
});

test('copies the diagnosis', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await failed(page, 'throw');
  await page.getByText('Ver diagnóstico', { exact: true }).click();
  await page.getByRole('button', { name: 'Copiar diagnóstico' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Copiado' }),
  ).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await text(page).innerText());
});

test('selects the text when the clipboard fails', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () =>
      Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await failed(page, 'throw');
  await page.getByText('Ver diagnóstico', { exact: true }).click();
  await page.getByRole('button', { name: 'Copiar diagnóstico' }).click();
  await expect(
    page
      .getByRole('status')
      .filter({ hasText: 'Selecciona el texto y cópialo' }),
  ).toBeVisible();
  const selected = await page.evaluate(() => getSelection()?.toString());
  expect(selected).toBe(await text(page).innerText());
});

test('an integrity error has a diagnosis without message', async ({ page }) => {
  await failed(page, 'integrity-failed');
  await page.getByText('Ver diagnóstico', { exact: true }).click();
  const shown = await text(page).innerText();
  expect(shown).toContain('\nerror: integrity-failed\n');
  expect(shown).not.toContain('message:');
});

test('an expected error has no diagnosis', async ({ page }) => {
  await failed(page, 'oom');
  await expect(page.getByText('Ver diagnóstico')).toHaveCount(0);
});

// El esquema se fija antes de cargar: cambiar el tema con la página abierta
// dispara la transición de color del body, y axe la mediría a mitad de camino
// (falló así en la CI del #84).
for (const scheme of ['light', 'dark'] as const) {
  test(`the open diagnosis passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await failed(page, 'throw');
    await page.getByText('Ver diagnóstico', { exact: true }).click();
    const axe = await new AxeBuilder({ page }).include('main').analyze();
    expect(axe.violations).toEqual([]);
  });
}

test('the diagnosis in English', async ({ page }) => {
  await page.goto('/en/?fake=throw');
  await pick(page);
  await expect(page.getByText('See diagnostics', { exact: true })).toBeVisible({
    timeout: 15_000,
  });
  await page.getByText('See diagnostics', { exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Copy diagnostics' }),
  ).toBeVisible();
});

// Un navegador sin DecompressionStream: se quita antes de cargar.
const withoutDecompression = (page: Page) =>
  page.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'DecompressionStream');
  });

test('an unsupported browser says so in the drop zone', async ({ page }) => {
  await withoutDecompression(page);
  await page.goto('/');
  const alert = page.getByRole('alert');
  await expect(alert).toHaveText(
    'Tu navegador no puede ejecutar Contour. Actualízalo o prueba con otro.',
  );
  await expect(page.getByRole('button', { name: 'Elegir fotos' })).toBeHidden();
  await expect(page.getByRole('radiogroup')).toBeHidden();
  expect(await verticalShift(page)).toBe(0);

  // Soltar una foto no agrega nada.
  const drop = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(
      new File([new Uint8Array(8)], 'a.png', { type: 'image/png' }),
    );
    return data;
  });
  await page.dispatchEvent('main', 'drop', { dataTransfer: drop });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(alert).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the unsupported message passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await withoutDecompression(page);
    await page.goto('/');
    await expect(page.getByRole('alert')).toBeVisible();
    const axe = await new AxeBuilder({ page }).include('main').analyze();
    expect(axe.violations).toEqual([]);
  });
}

test('the unsupported message in English', async ({ page }) => {
  await withoutDecompression(page);
  await page.goto('/en/');
  await expect(page.getByRole('alert')).toHaveText(
    "Your browser can't run Contour. Update it or try another one.",
  );
});

test('a capable browser shows no unsupported message', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
