import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Instalar Contour en el celular, con FakeSegmenter (#72,
// docs/specs/2026-12-03-instalar.md).

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

const offer = (page: Page) =>
  page.getByRole('region', { name: 'Instalar Contour' });

// Procesa una foto con la descarga lenta del fake, para que aparezca la
// pregunta de "Guardar", y la responde.
async function answer(page: Page, choice: 'Guardar' | 'No guardar') {
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  await page
    .getByRole('region', { name: 'Guardar la calidad' })
    .getByRole('button', { name: choice, exact: true })
    .click();
}

// Un `beforeinstallprompt` como el de Chrome, que Playwright no dispara. Su
// `prompt()` cuenta en `window.__prompts`. Devuelve si la página lo canceló.
function fakePromptEvent(
  page: Page,
  outcome: 'accepted' | 'dismissed' = 'accepted',
) {
  return page.evaluate((outcome) => {
    const counter = window as unknown as { __prompts?: number };
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: () => {
        counter.__prompts = (counter.__prompts ?? 0) + 1;
        return Promise.resolve();
      },
      userChoice: Promise.resolve({ outcome, platform: 'web' }),
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, outcome);
}

const prompts = (page: Page) =>
  page.evaluate(() => (window as unknown as { __prompts?: number }).__prompts);

test.describe('Android', () => {
  test.skip(({ isMobile }) => !isMobile, 'Solo en el celular.');

  // Chrome suele disparar el evento al cargar, antes de cualquier respuesta.
  test('offers to install only after Guardar', async ({ page }) => {
    await page.goto('/?fake=slow');
    expect(await fakePromptEvent(page)).toBe(true);
    await expect(offer(page)).toHaveCount(0);
    await answer(page, 'Guardar');
    await expect(offer(page)).toBeVisible();
    await expect(offer(page)).toContainText(
      'Agrega Contour a tu pantalla de inicio',
    );
    // Aparece al tocar "Guardar", que ya no existe: el foco viene aquí.
    await expect(
      offer(page).getByRole('button', { name: 'Instalar' }),
    ).toBeFocused();
    await offer(page).getByRole('button', { name: 'Instalar' }).click();
    await expect(offer(page)).toHaveCount(0);
    expect(await prompts(page)).toBe(1);
    // Instalada: no vuelve.
    await page.reload();
    await fakePromptEvent(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
  });

  // Lo común en Chrome: el evento llega segundos después de "Guardar",
  // cuando la persona ya volvió a mirar la foto. La oferta aparece sin
  // mover la página ni el foco (revisión final).
  test('a late offer does not move the page or the focus', async ({ page }) => {
    await page.goto('/?fake=slow');
    await answer(page, 'Guardar');
    await expect(
      page.getByRole('region', { name: 'Guardar la calidad' }),
    ).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    const before = await page.evaluate(() => document.activeElement?.tagName);
    await fakePromptEvent(page);
    await expect(offer(page)).toHaveCount(1);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe(
      before,
    );
  });

  test('Ahora no closes the offer for good', async ({ page }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page);
    await answer(page, 'Guardar');
    await offer(page).getByRole('button', { name: 'Ahora no' }).click();
    await expect(offer(page)).toHaveCount(0);
    expect(await prompts(page)).toBeUndefined();
    await page.reload();
    await fakePromptEvent(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
  });

  // Cerrar el diálogo del sistema cuenta como "Ahora no" (spec, "Android").
  test('closing the system dialog counts as Ahora no', async ({ page }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page, 'dismissed');
    await answer(page, 'Guardar');
    await offer(page).getByRole('button', { name: 'Instalar' }).click();
    await expect(offer(page)).toHaveCount(0);
    await page.reload();
    await fakePromptEvent(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
  });

  // Otra pestaña la cerró: esta también la oculta (revisión final).
  test('Ahora no in another tab hides the offer here', async ({
    page,
    context,
  }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page);
    await answer(page, 'Guardar');
    await expect(offer(page)).toBeVisible();
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() =>
      localStorage.setItem('contour:install-offer', 'dismissed'),
    );
    await expect(offer(page)).toHaveCount(0);
  });

  // La región se inserta ya llena, y VoiceOver no siempre la lee: la anuncia
  // la región fija de la app, como la nota de espacio (revisión final).
  test('announces the offer in the fixed status region', async ({ page }) => {
    await page.goto('/?fake=slow');
    await answer(page, 'Guardar');
    await page.evaluate(() => window.scrollTo(0, 0));
    await fakePromptEvent(page);
    await expect(offer(page)).toBeVisible();
    await expect(offer(page)).not.toHaveAttribute('aria-live');
    await expect(page.locator('p[role="status"]')).toHaveText(
      'Agrega Contour a tu pantalla de inicio',
    );
  });

  test('appinstalled hides the offer', async ({ page }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page);
    await answer(page, 'Guardar');
    await expect(offer(page)).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(offer(page)).toHaveCount(0);
  });

  test('does not offer with No guardar', async ({ page }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page);
    await answer(page, 'No guardar');
    await expect(
      page.getByRole('region', { name: 'Guardar la calidad' }),
    ).toHaveCount(0);
    await expect(offer(page)).toHaveCount(0);
  });

  test('has no accessibility violations with the offer', async ({ page }) => {
    await page.goto('/?fake=slow');
    await fakePromptEvent(page);
    await answer(page, 'Guardar');
    await expect(offer(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });
});

test.describe('iPhone', () => {
  test.skip(({ isMobile }) => !isMobile, 'Solo en el celular.');
  test.use({ userAgent: IPHONE });

  test('shows the steps after Guardar, once', async ({ page }) => {
    await page.goto('/?fake=slow');
    await expect(offer(page)).toHaveCount(0);
    await answer(page, 'Guardar');
    await expect(offer(page)).toContainText(
      'Para tenerla en tu pantalla de inicio: Compartir → Agregar a inicio. La app instalada descarga la calidad una vez más.',
    );
    await expect(
      offer(page).getByRole('button', { name: 'Instalar' }),
    ).toHaveCount(0);
    await expect(
      offer(page).getByRole('button', { name: 'Entendido' }),
    ).toBeFocused();
    await offer(page).getByRole('button', { name: 'Entendido' }).click();
    await expect(offer(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(offer(page)).toHaveCount(0);
  });
});

test('offers nothing on desktop', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Solo en el computador.');
  await page.goto('/?fake=slow');
  // Chrome de escritorio también lo dispara: se cancela igual.
  expect(await fakePromptEvent(page)).toBe(true);
  await answer(page, 'Guardar');
  await expect(
    page.getByRole('region', { name: 'Guardar la calidad' }),
  ).toHaveCount(0);
  await expect(offer(page)).toHaveCount(0);
});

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
