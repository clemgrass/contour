import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';

// Privacidad en su propia página (#80, docs/specs/2026-12-04-pagina-privacidad.md).

for (const [path, other, title, back, stored] of [
  [
    '/privacidad/',
    '/en/privacy/',
    'Privacidad',
    'Volver a Contour',
    'si elegiste “Guardar”, la calidad que descargaste',
  ],
  [
    '/en/privacy/',
    '/privacidad/',
    'Privacy',
    'Back to Contour',
    'if you chose “Save”, the quality you downloaded',
  ],
] as const) {
  const home = path === '/privacidad/' ? '/' : '/en/';

  test(`shows the privacy page at ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
    await expect(page).toHaveTitle(`${title} · Contour`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      new RegExp(`${path}$`),
    );
    await expect(page.getByRole('main')).toContainText(stored);
    await expect(
      page.getByRole('link', { name: /(Ayuda de|Help)/ }),
    ).toHaveCount(7);
  });

  test(`links back home and to the other language (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    await expect(page.getByRole('link', { name: back })).toHaveAttribute(
      'href',
      home,
    );
    await expect(
      page.getByRole('banner').getByRole('link', { name: 'Contour' }),
    ).toHaveAttribute('href', home);
    await expect(
      page.getByRole('banner').getByRole('link', { name: /^(EN|ES) · / }),
    ).toHaveAttribute('href', other);
  });

  test(`never loads the app engine or the model (${path})`, async ({
    page,
  }) => {
    const requested: string[] = [];
    page.on('request', (request) => requested.push(request.url()));
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    expect(requested.filter((url) => /\/modelo\/|worker/.test(url))).toEqual(
      [],
    );
  });

  test(`has no accessibility violations (${path})`, async ({ page }) => {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the prerendered privacy page has its content', async ({ page }) => {
    await page.goto('/privacidad/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Privacidad',
    );
    await expect(page.locator('a[href="/licencias.txt"]')).toBeAttached();
  });
});

test.describe('English browser', () => {
  test.use({ locale: 'en-US' });

  test('the language hint suggests the English privacy page', async ({
    page,
  }) => {
    await page.goto('/privacidad/');
    await expect(
      page.getByRole('link', { name: 'This page is also in English' }),
    ).toHaveAttribute('href', '/en/privacy/');
  });
});

test('does not serve the bare template', async ({ request }) => {
  const response = await request.get('/privacy.html');
  const body = response.ok() ? await response.text() : '';
  expect(body).not.toContain('<!--app-head-->');
  expect(body).not.toContain('privacy-main');
});

test('lists both privacy pages in the sitemap', async ({ request }) => {
  const sitemap = await (await request.get('/sitemap.xml')).text();
  const locs = [...sitemap.matchAll(/<loc>[^<]*?(\/[^<]*)<\/loc>/g)].map(
    (match) => new URL(match[0].slice(5, -6)).pathname,
  );
  expect(locs).toEqual(['/', '/en/', '/privacidad/', '/en/privacy/']);
});
