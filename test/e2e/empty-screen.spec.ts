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

test('recommends Normal on a desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'En el celular emulado el puntero es táctil');
  await page.goto('/');
  const normal = page.getByRole('radio', { name: /^Normal/ });
  await expect(normal).toBeChecked();
  await expect(normal).toHaveAccessibleName(/Recomendada aquí/);
  await expect(page.getByText('Puedes cambiarla después')).toBeVisible();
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
