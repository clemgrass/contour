import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from './fixtures.ts';
import { verticalShift } from './layout-shift.ts';

// Chip de idioma y aviso de la otra versión (ADR 0019).

const HINT_EN = 'This page is also in English';
const HINT_ES = 'Esta página también está en español';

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
    // El aviso va fijo abajo: no empuja nada (CLS).
    expect(await verticalShift(page)).toBe(0);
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

  test('closes the hint with a tap just outside the X', async ({ page }) => {
    // Área táctil de 44 px (spec visual, "Botones"): un toque 4 px por
    // encima del botón todavía lo acierta.
    await page.goto('/');
    const close = page.getByRole('button', { name: 'Close' });
    const box = await close.boundingBox();
    if (!box) throw new Error('El botón de cerrar no tiene caja');
    await page.mouse.click(box.x + box.width / 2, box.y - 4);
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
  });

  test('works with storage blocked', async ({ page }) => {
    // Como una ventana privada o con el almacenamiento bloqueado: leer
    // localStorage lanza. Nada puede romper la página (el fixture falla
    // ante cualquier error sin atrapar).
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.getByRole('link', { name: HINT_EN })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('link', { name: HINT_EN })).toHaveCount(0);
    await page.getByRole('button', { name: 'Cambiar tema' }).click();
    await expect
      .poll(() =>
        page.evaluate(() => getComputedStyle(document.body).backgroundColor),
      )
      .toBe('rgb(0, 0, 0)');
  });

  // Lo enfocado con el teclado nunca queda debajo del aviso: `html` lleva
  // `scroll-padding-bottom` con su alto (auditoría visual, V2; WCAG 2.4.11).
  // En 360 px, con una foto vertical, tapaba "Cancelar" mientras se procesa.
  test('the hint never covers the focused control', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/?fake=slow');
    const hint = page.getByRole('complementary', { name: HINT_EN });
    await expect(hint).toBeVisible();
    await page
      .locator('main input[type="file"]')
      .first()
      .setInputFiles({
        name: 'retrato.png',
        mimeType: 'image/png',
        buffer: readFileSync('test/fixtures/photos/figure.png'),
      });
    const cancel = page.getByRole('button', { name: 'Cancelar' });
    await expect(cancel).toBeVisible();
    // Con Tab desde arriba, como lo haría una persona.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('body').focus();
    for (let i = 0; i < 30; i++) {
      await page.keyboard.press('Tab');
      if (
        await cancel.evaluate((element) => element === document.activeElement)
      )
        break;
    }
    await expect(cancel).toBeFocused();
    const cancelBox = await cancel.boundingBox();
    const hintBox = await hint.boundingBox();
    if (!cancelBox || !hintBox) throw new Error('Sin cajas');
    expect(cancelBox.y + cancelBox.height).toBeLessThanOrEqual(hintBox.y);
  });

  test('closing the hint drops the scroll padding', async ({ page }) => {
    await page.goto('/');
    const padding = () =>
      page.evaluate(
        () => getComputedStyle(document.documentElement).scrollPaddingBottom,
      );
    await expect(page.getByRole('link', { name: HINT_EN })).toBeVisible();
    expect(await padding()).not.toBe('auto');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByRole('link', { name: HINT_EN })).toBeHidden();
    expect(await padding()).toBe('auto');
  });

  // El aviso va fijo abajo: al final de la página no tapa lo último. Se mide
  // en la de privacidad, la más larga (#75, #80).
  for (const size of ['13px', '40px'] as const) {
    test(`leaves the end of the page readable (text ${size})`, async ({
      page,
    }) => {
      await page.goto('/privacidad/');
      // Con texto grande el aviso ocupa dos líneas: el espacio que deja
      // tiene que crecer con él (revisión final).
      // Con `style`: la CSP no deja agregar una hoja en línea.
      const hint = page.getByRole('complementary', { name: HINT_EN });
      await expect(hint).toBeVisible();
      await hint.evaluate((element: HTMLElement, value) => {
        element.style.setProperty('font-size', value, 'important');
      }, size);
      const last = page
        .getByRole('region', { name: 'Privacidad' })
        .locator(':scope > :last-child');
      // El alto del aviso se mide en el cuadro siguiente: lo que queda al
      // bajar hasta el final, cuando ya se midió.
      await expect
        .poll(async () => {
          await page.evaluate(() =>
            window.scrollTo(0, document.documentElement.scrollHeight),
          );
          const lastBox = await last.boundingBox();
          const hintBox = await hint.boundingBox();
          if (!lastBox || !hintBox) return Infinity;
          return lastBox.y + lastBox.height - hintBox.y;
        })
        .toBeLessThanOrEqual(0);
      await expect(last).toBeInViewport();
    });
  }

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
    // Espera a que /en/ cargue: el aviso se decide en onMount.
    await page.waitForLoadState('load');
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
