import { expect, test } from './fixtures.ts';

// Instalar Contour en el celular, con FakeSegmenter (#72,
// docs/specs/2026-12-03-instalar.md).

// Chrome lee el manifest de cada idioma sin errores. Instalar de verdad no se
// puede desde Playwright: queda para el celular real.
test('Chrome reads the manifest in both languages', async ({
  page,
  context,
}) => {
  for (const [path, manifest] of [
    ['/', '/manifest.webmanifest'],
    ['/en/', '/en/manifest.webmanifest'],
  ] as const) {
    await page.goto(path);
    const cdp = await context.newCDPSession(page);
    const { url, errors } = await cdp.send('Page.getAppManifest');
    expect(new URL(url).pathname).toBe(manifest);
    expect(errors).toEqual([]);
    await cdp.detach();

    const response = await page.request.get(manifest);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('manifest+json');
  }
});
