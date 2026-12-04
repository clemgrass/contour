import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { verticalShift } from './layout-shift.ts';

// "Borrar" lo guardado en la página de privacidad (#76,
// docs/specs/2026-12-04-boton-borrar.md). El inicio corre con FakeSegmenter:
// el modelo en OPFS lo escribe el test.

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const PRIVACY = '/privacidad/';
const stored = (page: Page) => page.getByTestId('stored');
const eraseButton = (page: Page) =>
  stored(page).getByRole('button', { name: 'Borrar' });
const dialog = (page: Page) =>
  page.getByRole('dialog', { name: '¿Borrar lo guardado?' });
const prompt = (page: Page) =>
  page.getByRole('region', { name: 'Guardar la calidad' });

// Lo que el test escribió o el navegador guardó para Contour.
const state = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const models = await root.getDirectoryHandle('modelo').then(
      () => true,
      () => false,
    );
    return {
      models,
      registrations: (await navigator.serviceWorker.getRegistrations()).length,
      caches: (await caches.keys()).filter((name) =>
        name.startsWith('contour-offline-'),
      ).length,
      answer: localStorage.getItem('contour:save-model'),
      theme: localStorage.getItem('contour:theme'),
      lang: localStorage.getItem('contour:lang'),
    };
  });

// Un archivo del modelo en OPFS, como lo deja el motor real.
const writeModel = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const models = await root.getDirectoryHandle('modelo', { create: true });
    const folder = await models.getDirectoryHandle('v1', { create: true });
    const file = await folder.getFileHandle('a.bin', { create: true });
    const writable = await file.createWritable();
    await writable.write(new Uint8Array(2_000_000));
    await writable.close();
  });

// Un inicio con el fake lento, una foto y la pregunta respondida.
async function homeWithPhoto(context: BrowserContext, choice?: 'Guardar') {
  const home = await context.newPage();
  await home.goto('/?fake=slow');
  await home.locator('main input[type="file"]').first().setInputFiles(photo);
  if (choice) {
    await prompt(home)
      .getByRole('button', { name: choice, exact: true })
      .click();
  }
  return home;
}

test('erases the model, the offline copy and the answer', async ({
  page,
  context,
}) => {
  const home = await homeWithPhoto(context, 'Guardar');
  await expect.poll(async () => (await state(home)).caches).toBe(1);
  await home.close();
  await page.goto(PRIVACY);
  await page.evaluate(() => {
    localStorage.setItem('contour:theme', 'dark');
    localStorage.setItem('contour:lang', 'es');
  });
  await writeModel(page);
  await page.reload();

  await expect(stored(page)).toContainText(
    /^Guardado en este navegador: (\d+ MB|menos de 1 MB)\./,
  );
  await eraseButton(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(
    'Se borrarán la calidad descargada y la copia para usar sin conexión.',
  );
  await expect(
    dialog(page).getByRole('button', { name: 'Cancelar' }),
  ).toBeFocused();
  const dialogAxe = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(dialogAxe.violations).toEqual([]);
  await dialog(page).getByRole('button', { name: 'Borrar' }).click();

  await expect(page.getByRole('status')).toHaveText(
    'Listo. No queda nada guardado.',
  );
  await expect(dialog(page)).toHaveCount(0);
  await expect(eraseButton(page)).toHaveCount(0);
  expect(await state(page)).toEqual({
    models: false,
    registrations: 0,
    caches: 0,
    answer: null,
    theme: 'dark',
    lang: 'es',
  });
  await page.reload();
  await expect(stored(page)).toHaveText(
    'No hay nada guardado en este navegador.',
  );
});

test('Cancelar and Esc erase nothing', async ({ page }) => {
  await page.goto(PRIVACY);
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  await page.reload();
  await eraseButton(page).click();
  await dialog(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(eraseButton(page)).toBeFocused();
  await eraseButton(page).click();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  expect((await state(page)).answer).toBe('no');
});

// Al volver a la pestaña se lee de nuevo: lo guardado pudo cambiar en el
// inicio (revisión del #76).
const comeBack = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('reads again when you come back to the tab', async ({ page }) => {
  await page.goto(PRIVACY);
  await expect(stored(page)).toHaveText(
    'No hay nada guardado en este navegador.',
  );
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'yes'));
  await comeBack(page);
  await expect(stored(page)).toContainText('Guardado en este navegador');
  await eraseButton(page).click();
  await dialog(page).getByRole('button', { name: 'Borrar' }).click();
  await expect(stored(page)).toHaveText('Listo. No queda nada guardado.');
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  await comeBack(page);
  await expect(stored(page)).toContainText('Guardado en este navegador');
});

test('says nothing is stored, without a button', async ({ page }) => {
  await page.goto(PRIVACY);
  await expect(stored(page)).toHaveText(
    'No hay nada guardado en este navegador.',
  );
  await expect(eraseButton(page)).toHaveCount(0);
});

test('shows the size in English', async ({ page }) => {
  await page.goto('/en/privacy/');
  await writeModel(page);
  await page.reload();
  await expect(stored(page)).toContainText(
    /^Stored in this browser: (\d+ MB|less than 1 MB)\./,
  );
  await expect(stored(page).getByRole('button')).toHaveText('Delete');
});

test('waits for a batch in another tab', async ({ page, context }) => {
  await page.goto(PRIVACY);
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  const home = await homeWithPhoto(context);
  await page.reload();
  await expect(eraseButton(page)).toBeDisabled();
  await expect(stored(page)).toContainText(
    'Espera a que termine el lote en tu otra pestaña.',
  );
  // Con una sola foto, quitarla es "Cancelar".
  // Mientras espera, la otra pestaña guardó algo más: al soltar el bloqueo,
  // la línea lo cuenta.
  await writeModel(home);
  await home.getByRole('button', { name: 'Cancelar' }).click();
  await expect(eraseButton(page)).toBeEnabled({ timeout: 5000 });
  await expect(stored(page)).toHaveText(
    /^Guardado en este navegador: [1-9]\d* MB\./,
  );
});

test('another home tab forgets and asks again', async ({ page, context }) => {
  const home = await homeWithPhoto(context, 'Guardar');
  await expect.poll(async () => (await state(home)).caches).toBe(1);
  await expect(prompt(home)).toHaveCount(0);
  await page.goto(PRIVACY);
  // El lote del inicio termina y suelta el bloqueo.
  await expect(eraseButton(page)).toBeEnabled({ timeout: 10_000 });
  await eraseButton(page).click();
  await dialog(page).getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByRole('status')).toHaveText(
    'Listo. No queda nada guardado.',
  );

  await expect
    .poll(async () => {
      const { registrations, caches } = await state(home);
      return registrations + caches;
    })
    .toBe(0);
  await home
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({
      ...photo,
      name: 'otra.png',
    });
  await expect(prompt(home)).toBeVisible();
});

test('the line does not move the page', async ({ page }) => {
  await page.goto(PRIVACY);
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'no'));
  await page.reload();
  await expect(eraseButton(page)).toBeVisible();
  expect(await verticalShift(page)).toBe(0);
  const mainAxe = await new AxeBuilder({ page }).include('main').analyze();
  expect(mainAxe.violations).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('keeps only the manual routes', async ({ page }) => {
    await page.goto(PRIVACY);
    await expect(eraseButton(page)).toHaveCount(0);
    await expect(page.getByRole('main')).toContainText(
      'También puedes borrarlo a mano',
    );
  });
});

// Inicio → Privacidad → "Borrar" → Atrás: el inicio vuelve del bfcache y
// puede no recibir el evento `storage`. Playwright no deja probar el bfcache
// de verdad (#80): se borra la respuesta en el mismo documento, que no
// dispara `storage`, y se simula el `pageshow` (revisión del #76).
test('a home page back from the bfcache asks again', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.evaluate(() => localStorage.setItem('contour:save-model', 'yes'));
  await page.reload();
  await page.evaluate(() => {
    localStorage.removeItem('contour:save-model');
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
  });
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await expect(prompt(page)).toBeVisible();
});
