import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Sección de privacidad (#75, docs/specs/2026-12-03-privacidad.md).

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const section = (page: Page, name: 'Privacidad' | 'Privacy') =>
  page.getByRole('region', { name });
const helpLinks = (page: Page, name: 'Privacidad' | 'Privacy') =>
  section(page, name).getByRole('link', { name: /(Ayuda de|Help)/ });

for (const [path, name, id, firefox] of [
  ['/', 'Privacidad', 'privacidad', 'https://support.mozilla.org/es/'],
  ['/en/', 'Privacy', 'privacy', 'https://support.mozilla.org/en-US/'],
] as const) {
  test(`shows the section at the end of ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(section(page, name)).toHaveAttribute('id', id);
    const heading = page.getByRole('heading', { level: 2, name, exact: true });
    await heading.scrollIntoViewIfNeeded();
    await expect(heading).toBeInViewport();
    // Texto sin espacios sueltos junto a los paréntesis de las ayudas.
    // Regex: con un string, Playwright recorta los espacios del esperado.
    await expect(section(page, name)).not.toContainText(/\( | \)/);
    // El aviso para lectores de pantalla va separado del texto del enlace.
    await expect(section(page, name)).not.toContainText(/\S\((se abre|opens)/);
    await expect(helpLinks(page, name)).toHaveCount(7);
    for (const link of await helpLinks(page, name).all()) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
      await expect(link).toHaveAttribute('rel', /noreferrer/);
    }
    await expect(
      helpLinks(page, name).filter({ hasText: 'Mozilla' }),
    ).toHaveAttribute('href', new RegExp(`^${firefox}`));
  });

  test(`has no accessibility violations in the section (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    await section(page, name).scrollIntoViewIfNeeded();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the prerendered page already has the section', async ({ page }) => {
    await page.goto('/');
    await expect(section(page, 'Privacidad')).toBeAttached();
    await expect(
      section(page, 'Privacidad').locator('a[href="/licencias.txt"]'),
    ).toBeAttached();
  });
});

test('the lock line takes you to the section', async ({ page }) => {
  await page.goto('/');
  await page
    .getByRole('link', { name: 'Todo ocurre en tu navegador.' })
    .click();
  await expect(page).toHaveURL(/#privacidad$/);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Privacidad', exact: true }),
  ).toBeInViewport();
});

test('the top bar links the section on desktop only', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  const link = page
    .getByRole('banner')
    .getByRole('link', { name: 'Privacidad' });
  if (testInfo.project.name === 'mobile') {
    await expect(link).toBeHidden();
    return;
  }
  await expect(link).toHaveAttribute('href', '#privacidad');
  await link.click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Privacidad', exact: true }),
  ).toBeInViewport();
});

test('the save question links the section', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  const prompt = page.getByRole('region', { name: 'Guardar la calidad' });
  await expect(prompt).toContainText('También puedes borrarla en Privacidad.');
  await expect(
    prompt.getByRole('link', { name: 'Privacidad' }),
  ).toHaveAttribute('href', '#privacidad');
});

test('stays after the photos once there are photos', async ({ page }) => {
  await page.goto('/');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await expect(
    page.getByRole('button', { name: /^(Descargar|Guardar) PNG$/ }),
  ).toBeEnabled({ timeout: 15_000 });
  const main = await page.locator('main').boundingBox();
  const privacy = await section(page, 'Privacidad').boundingBox();
  expect(main && privacy).toBeTruthy();
  if (main && privacy) {
    expect(privacy.y).toBeGreaterThanOrEqual(main.y + main.height);
  }
});

test('serves the third-party licenses as text', async ({ request }) => {
  const response = await request.get('/licencias.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/^text\/plain/);
  const body = await response.text();
  expect(body).toContain('onnxruntime-web');
  expect(body).toContain('MODNet');
  expect(body).toBe(readFileSync('THIRD_PARTY_LICENSES', 'utf8'));
});
