import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { readCspViolations } from './csp.ts';
import { headersFor, parseHeaders } from '../../scripts/headers.ts';

test('shows the app title', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contour');
});

test('serves the headers from _headers', async ({ page }) => {
  // Evita el falso verde de una página servida sin CSP (por ejemplo, por vite dev).
  const expected = headersFor(
    parseHeaders(readFileSync('public/_headers', 'utf8')),
    '/',
  );
  const response = await page.goto('/');
  const headers = response?.headers() ?? {};
  for (const [name, value] of expected) {
    expect(headers[name.toLowerCase()], name).toBe(value);
  }
});

test('has no accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  // Las violaciones de la app se revisan antes de que axe inyecte su código.
  expect(await readCspViolations(page)).toEqual([]);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});
