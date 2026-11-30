import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { layoutShift } from './layout-shift.ts';

// Pantalla vacía (docs/specs/2026-11-29-pantalla-vacia.md).

test('shows the drop zone with the button disabled for now', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeDisabled();
  await expect(page.getByText('Muy pronto')).toBeVisible();
  await expect(
    page.getByText('o arrástralas aquí · JPEG, PNG o WebP'),
  ).toBeVisible();
  await expect(page.getByText('Todo ocurre en tu navegador.')).toBeVisible();
});

test('recommends Normal with 8 GB', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 }),
  );
  await page.goto('/');
  const normal = page.getByRole('radio', { name: /^Normal/ });
  await expect(normal).toBeChecked();
  await expect(normal).toHaveAccessibleName(/Recomendada aquí/);
  await expect(page.getByText('Puedes cambiarla después')).toBeVisible();
});

// Como Safari en iOS: sin deviceMemory, decide el puntero (spec de la app).
test('decides by the pointer without deviceMemory', async ({
  page,
  isMobile,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => undefined }),
  );
  await page.goto('/');
  const expected = isMobile ? /^Rápido/ : /^Normal/;
  await expect(page.getByRole('radio', { name: expected })).toBeChecked();
});

test('recommends Fast with 4 GB, warns about Máximo detalle and does not shift', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 4 }),
  );
  await page.goto('/');
  const fast = page.getByRole('radio', { name: /^Rápido/ });
  await expect(fast).toBeChecked();
  await expect(fast).toHaveAccessibleName(/Recomendada aquí/);
  await expect(
    page.getByText(
      'En celulares, Máximo detalle puede cerrar la página por falta de memoria',
    ),
  ).toBeVisible();
  expect(await layoutShift(page)).toBe(0);
  // El aviso acompaña a la opción que advierte (spec de la app, "Calidad").
  await expect(
    page.getByRole('radio', { name: /^Máximo detalle/ }),
  ).toHaveAccessibleDescription(/puede cerrar la página/);
  await expect(page.locator('[aria-live]')).toHaveCount(0);
});

test('keeps each quality name on one line at 360 px', async ({ page }) => {
  // El ancho del celular de referencia (Galaxy A06).
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/');
  const heights = await page
    .locator('.q-name')
    .evaluateAll((names) => names.map((name) => name.clientHeight));
  const [first = 0] = heights;
  for (const height of heights) expect(height).toBe(first);
});

test('keeps the privacy line visible with the language hint', async ({
  browser,
}) => {
  const context = await browser.newContext({ locale: 'en-US' });
  const page = await context.newPage();
  await page.goto('/');
  const hint = page.getByRole('complementary');
  await expect(hint).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const privacy = await page
    .getByText('Todo ocurre en tu navegador.')
    .boundingBox();
  const box = await hint.boundingBox();
  expect(privacy && box).toBeTruthy();
  if (privacy && box) {
    expect(privacy.y + privacy.height).toBeLessThanOrEqual(box.y);
  }
  await context.close();
});

test('keeps a hovered card visible on desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Sin hover en una pantalla táctil');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const card = page.locator('.q-opt').first();
  // Lo que se ve: el fondo de la tarjeta, pasado a RGB con un canvas y
  // compuesto sobre el fondo de la página. Suma de los tres canales.
  const visible = () =>
    card.evaluate((el) => {
      const context = new OffscreenCanvas(1, 1).getContext('2d');
      if (!context) throw new Error('Sin canvas 2D');
      context.fillStyle = getComputedStyle(document.body).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      context.fillStyle = getComputedStyle(el).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data;
      return r + g + b;
    });
  const before = await visible();
  await card.hover();
  // Con un fondo mezclado con transparente, la tarjeta se oscurece hasta
  // casi el negro de la página.
  await expect.poll(visible).toBeGreaterThan(before);
});

test('changes quality with the keyboard', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 }),
  );
  await page.goto('/');
  const normal = page.getByRole('radio', { name: /^Normal/ });
  await expect(normal).toBeChecked();
  await normal.focus();
  await page.keyboard.press('ArrowDown');
  await expect(
    page.getByRole('radio', { name: /^Máximo detalle/ }),
  ).toBeChecked();
});

test('shows the times in words', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('unos 4 s')).toBeVisible();
  await page.goto('/en/');
  await expect(page.getByText('about 4 s')).toBeVisible();
  await expect(
    page.getByRole('radio', { name: /^Maximum detail/ }),
  ).toHaveCount(1);
});

for (const path of ['/', '/en/']) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`has no accessibility violations on ${path} (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(path);
      await expect(page.getByRole('radio')).toHaveCount(3);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}
