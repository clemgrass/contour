import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { verticalShift } from './layout-shift.ts';

// El aviso si la pestaña se cayó (#77, docs/specs/2026-12-04-aviso-caida.md).
// Una caída real no se puede provocar en Playwright: la marca se pone antes
// de cargar, como la dejaría una pestaña que se cayó.

const KEY = 'contour:crash';
const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'La página se cerró' });
const mark = (page: Page) =>
  page.evaluate((key) => sessionStorage.getItem(key), KEY);

// Pone la marca solo en la primera carga: si no, cada recarga la pondría
// de nuevo.
async function crashedWith(page: Page, raw: string) {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem('crash-test-done')) return;
      sessionStorage.setItem('crash-test-done', '1');
      sessionStorage.setItem(key, value);
    },
    [KEY, raw] as const,
  );
}
const markOf = (quality: string) => JSON.stringify({ quality, startedAt: 1 });

for (const [quality, name, advice, lighter] of [
  ['detail', 'Máximo detalle', 'Prueba con Normal o Rápido.', /^Normal/],
  ['normal', 'Normal', 'Prueba con Rápido.', /^Rápido/],
  ['fast', 'Rápido', 'Cierra otras pestañas y vuelve a intentarlo.', /^Rápido/],
] as const) {
  test(`warns after a crash with ${quality}`, async ({ page }) => {
    await crashedWith(page, markOf(quality));
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toContainText(
      `Se cerró mientras quitaba el fondo con ${name}, probablemente por falta de memoria. Tus fotos no se guardaron. ${advice}`,
    );
    const ok = dialog(page).getByRole('button', { name: 'Entendido' });
    await expect(ok).toBeFocused();
    await expect(dialog(page).getByRole('button')).toHaveCount(1);
    expect(await mark(page)).toBeNull();
    await ok.click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('radio', { name: lighter })).toBeChecked();
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });
}

test('Esc closes the warning', async ({ page }) => {
  await crashedWith(page, markOf('normal'));
  await page.goto('/');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('a click on the backdrop closes the warning', async ({ page }) => {
  await crashedWith(page, markOf('normal'));
  await page.goto('/');
  await expect(dialog(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(dialog(page)).toHaveCount(0);
});

test('ignores and deletes an unreadable mark', async ({ page }) => {
  await crashedWith(page, '{');
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect.poll(() => mark(page)).toBeNull();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('warns in English', async ({ page }) => {
  await crashedWith(page, markOf('detail'));
  await page.goto('/en/');
  const english = page.getByRole('dialog', { name: 'The page closed' });
  await expect(english).toContainText(
    "It closed while removing the background with Maximum detail, probably because it ran out of memory. Your photos weren't saved. Try Normal or Fast.",
  );
  await expect(english.getByRole('button')).toHaveText('Got it');
});

test('the warning does not move the page', async ({ page }) => {
  await crashedWith(page, markOf('detail'));
  await page.goto('/');
  await expect(dialog(page)).toBeVisible();
  expect(await verticalShift(page)).toBe(0);
});

// El esquema se fija antes de cargar: cambiar el tema con la página abierta
// dispara la transición de color, y axe la mediría a mitad de camino (#84).
for (const scheme of ['light', 'dark'] as const) {
  test(`the warning passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await crashedWith(page, markOf('detail'));
    await page.goto('/');
    await expect(dialog(page)).toBeVisible();
    const axe = await new AxeBuilder({ page }).include('dialog').analyze();
    expect(axe.violations).toEqual([]);
  });
}

test('marks the photo while it is processed', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await expect.poll(() => mark(page)).not.toBeNull();
  const marked = JSON.parse((await mark(page)) ?? '{}') as { quality?: string };
  expect(['fast', 'normal']).toContain(marked.quality);
  // Salir de la página no es una caída; volver del bfcache la marca de nuevo.
  await page.evaluate(() =>
    window.dispatchEvent(new PageTransitionEvent('pagehide')),
  );
  expect(await mark(page)).toBeNull();
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    ),
  );
  expect(await mark(page)).not.toBeNull();
  // "Descargar PNG" en escritorio, "Guardar PNG" en el celular.
  await expect(page.getByRole('button', { name: /PNG$/ })).toBeVisible({
    timeout: 15_000,
  });
  // Se quita cuando el motor queda libre, un instante después.
  await expect.poll(() => mark(page)).toBeNull();
});

test('privacy names the crash mark', async ({ page }) => {
  await page.goto('/privacidad/');
  const items = page.getByRole('main').getByRole('listitem');
  await expect(items.nth(1)).toHaveText(
    'mientras quitamos el fondo, la calidad en uso, para avisarte si la página se cierra; se borra al terminar;',
  );
  await expect(items.nth(2)).toContainText('tu tema, tu idioma');
});
