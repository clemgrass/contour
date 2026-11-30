import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { readCspViolations } from './csp.ts';
import {
  headersFor,
  parseHeaders,
  previewRules,
} from '../../scripts/headers.ts';

test('shows the heading', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Quita el fondo de tus fotos.',
  );
});

test('serves the headers from _headers', async ({ page, request }) => {
  // Evita el falso verde de una página servida sin CSP (por ejemplo, por vite dev).
  // `vite preview` suma el `report-uri` local de los tests (spec del #50).
  const rules = previewRules(
    parseHeaders(readFileSync('public/_headers', 'utf8')),
  );
  const expectHeaders = (path: string, headers: Record<string, string>) => {
    for (const [name, value] of headersFor(rules, path)) {
      // `null`: la cabecera no debe venir.
      expect(headers[name.toLowerCase()], `${path}: ${name}`).toBe(
        value ?? undefined,
      );
    }
  };

  const response = await page.goto('/');
  expectHeaders('/', response?.headers() ?? {});

  // Un asset con hash, que lleva su propio Cache-Control.
  const script = await page
    .locator('script[type="module"][src]')
    .first()
    .getAttribute('src');
  expect(script, 'index.html carga un script').toMatch(/^\/assets\//);
  const asset = await request.get(script ?? '');
  expectHeaders(script ?? '', asset.headers());
});

for (const path of ['/', '/en/']) {
  test(`has no accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Las violaciones de la app se revisan antes de que axe inyecte su código.
    expect(await readCspViolations(page)).toEqual([]);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}

// Search Console busca la etiqueta en la página de inicio (README).
test('carries the Search Console verification on /', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.locator('meta[name="google-site-verification"]'),
  ).toHaveAttribute('content', 'Pgl62UznK3pZSIrFysrNNRBkhRi3pbealDA9v_DbdyE');
});
