import { expect, test } from './fixtures.ts';

// Una página por idioma, prerenderizada (ADR 0019 y 0020).
const PAGES = [
  { path: '/', lang: 'es', heading: 'Quita el fondo de tus fotos.' },
  {
    path: '/en/',
    lang: 'en',
    heading: 'Remove the background from your photos.',
  },
] as const;

for (const { path, lang, heading } of PAGES) {
  test(`serves ${path} in ${lang}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
  });

  test(`annotates canonical and hreflang on ${path}`, async ({ page }) => {
    await page.goto(path);
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href');
    expect(canonical, 'canonical absoluto').toMatch(/^https?:\/\//);
    const url = new URL(canonical ?? '');
    expect(url.pathname).toBe(path);

    const alternates = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((links) =>
        links.map((link) => [
          link.getAttribute('hreflang'),
          link.getAttribute('href'),
        ]),
      );
    expect(alternates).toEqual([
      ['es', `${url.origin}/`],
      ['en', `${url.origin}/en/`],
      ['x-default', `${url.origin}/en/`],
    ]);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const { path, heading } of PAGES) {
    test(`shows the heading on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    });
  }
});

test('serves robots.txt with the sitemap', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m);

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  // El inicio y la privacidad, en los dos idiomas (#80).
  expect((await sitemap.text()).match(/<loc>/g)).toHaveLength(4);
});
