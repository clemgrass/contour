import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Chip de idioma y aviso de la otra versión (ADR 0019).

const HINT_EN = 'This page is also in English';
const HINT_ES = 'Esta página también está en español';

// Suma de los saltos de layout desde que cargó la página.
function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            total += (entry as PerformanceEntry & { value: number }).value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => resolve(total), 300);
      }),
  );
}

test.describe('English browser', () => {
  test.use({ locale: 'en-US' });

  test('suggests /en/ on / without redirecting or shifting', async ({
    page,
  }) => {
    await page.goto('/');
    const hint = page.getByRole('link', { name: HINT_EN });
    await expect(hint).toBeVisible();
    await expect(hint).toHaveAttribute('href', '/en/');
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await layoutShift(page)).toBe(0);
  });

  test('stays quiet on /en/', async ({ page }) => {
    await page.goto('/en/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.getByRole('link', { name: HINT_ES })).toHaveCount(0);
  });

  test('does not come back after closing it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
    expect(
      await page.evaluate(() => localStorage.getItem('contour:lang')),
    ).toBe('es');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`has no accessibility violations with the hint (${scheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/');
      await expect(page.getByRole('link', { name: HINT_EN })).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
});

test.describe('Spanish browser', () => {
  test.use({ locale: 'es-CL' });

  test('stays quiet on /', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
  });

  test('suggests / on /en/, in Spanish', async ({ page }) => {
    await page.goto('/en/');
    const hint = page.getByRole('link', { name: HINT_ES });
    await expect(hint).toBeVisible();
    await expect(hint).toHaveAttribute('href', '/');
  });

  test('the chip on / goes to /en/ and remembers it', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'EN · English' }).click();
    await expect(page).toHaveURL(/\/en\/$/);
    expect(
      await page.evaluate(() => localStorage.getItem('contour:lang')),
    ).toBe('en');
    // Eligió inglés: en /en/ ya no se sugiere el español.
    await expect(page.getByRole('link', { name: HINT_ES })).toHaveCount(0);
  });
});

test.describe('French browser', () => {
  test.use({ locale: 'fr-FR' });

  test('stays quiet', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
  });
});
