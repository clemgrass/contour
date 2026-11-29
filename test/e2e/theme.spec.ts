import { expect, test } from './fixtures.ts';

// Tokens, fuente y tema (docs/specs/2026-11-29-base-interfaz.md).

const bodyBackground = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

for (const [scheme, color] of [
  ['light', 'rgb(255, 255, 255)'],
  ['dark', 'rgb(0, 0, 0)'],
] as const) {
  test(`paints the ${scheme} background from the system`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/');
    expect(await bodyBackground(page)).toBe(color);
  });
}

test('loads Figtree from the site', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fonts.push(request.url());
  });
  await page.goto('/');
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return document.fonts.check('16px Figtree');
  });
  expect(loaded).toBe(true);
  expect(fonts).toHaveLength(1);
  expect(new URL(fonts[0] ?? '').pathname).toMatch(
    /^\/assets\/figtree-[\w-]+\.woff2$/,
  );
});
