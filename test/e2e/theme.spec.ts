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

test('applies the saved theme before the app runs', async ({
  page,
  request,
}) => {
  // theme.js tiene que ser un script clásico y bloqueante en el <head>, antes
  // de cualquier hoja de estilo: así el primer pintado ya usa el tema.
  const html = await (await request.get('/')).text();
  const head = html.slice(0, html.indexOf('</head>'));
  const script = head.indexOf('<script src="/theme.js"></script>');
  const stylesheet = head.search(/<link\b[^>]*rel="stylesheet"/);
  expect(script, 'theme.js en el <head>').toBeGreaterThan(-1);
  expect(script, 'antes de la hoja de estilo').toBeLessThan(stylesheet);

  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('contour:theme', 'dark'));
  await page.goto('/');
  expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)');
});

test('toggles and remembers the theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  await expect.poll(() => bodyBackground(page)).toBe('rgb(0, 0, 0)');
  expect(await page.evaluate(() => localStorage.getItem('contour:theme'))).toBe(
    'dark',
  );

  await page.reload();
  expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)');
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  await expect.poll(() => bodyBackground(page)).toBe('rgb(255, 255, 255)');
});

test('ignores an invalid saved theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => localStorage.setItem('contour:theme', 'azul'));
  await page.goto('/');
  expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)');
  expect(
    await page.evaluate(() => document.documentElement.dataset.theme),
  ).toBeUndefined();
});

// La barra del navegador (`theme-color`) sigue al tema elegido con el botón,
// no solo al del sistema (auditoría visual, V18). Sin elección, cada `meta`
// sigue su `media`.
const themeColors = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('meta[name="theme-color"]')].map(
      (meta) => (meta as HTMLMetaElement).content,
    ),
  );

test('the browser bar follows the chosen theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  expect(await themeColors(page)).toEqual(['#000000', '#000000']);
  await page.getByRole('button', { name: 'Cambiar tema' }).click();
  expect(await themeColors(page)).toEqual(['#ffffff', '#ffffff']);
});

test('the browser bar uses the saved theme on load', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() => localStorage.setItem('contour:theme', 'dark'));
  await page.goto('/');
  expect(await themeColors(page)).toEqual(['#000000', '#000000']);
});

test('without a choice the browser bar follows the system', async ({
  page,
}) => {
  await page.goto('/');
  expect(await themeColors(page)).toEqual(['#ffffff', '#000000']);
});
