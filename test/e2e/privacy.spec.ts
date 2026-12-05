import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Los enlaces del inicio a la privacidad (#75, #80;
// docs/specs/2026-12-04-pagina-privacidad.md) y las licencias.

const photo = {
  name: 'retrato.png',
  mimeType: 'image/png',
  buffer: readFileSync('test/fixtures/photos/photo.png'),
};
const lockName = {
  es: 'Todo ocurre en tu navegador.',
  en: 'Everything happens in your browser.',
} as const;

for (const [path, lang, target, title] of [
  ['/', 'es', '/privacidad/', 'Privacidad'],
  ['/en/', 'en', '/en/privacy/', 'Privacy'],
] as const) {
  // Privacidad en su propia página (#80): el inicio ya no trae la sección.
  test(`the home page has no privacy section (${path})`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('region', { name: title })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  });

  test(`the lock line takes you to the privacy page (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    const lock = page.getByRole('link', { name: lockName[lang] });
    await expect(lock).toHaveAttribute('href', target);
    await lock.click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  });
}

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('the prerendered home links the privacy page', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Privacidad' })).toHaveCount(
      0,
    );
    await expect(page.getByRole('link', { name: lockName.es })).toHaveAttribute(
      'href',
      '/privacidad/',
    );
  });
});

// Área táctil de 44 px (spec visual, "Botones"): un toque 10 px por encima
// del texto todavía lo acierta; uno al costado, en la línea vacía, no.
test('the lock line has a 44 px touch area, only as wide as its text', async ({
  page,
}) => {
  await page.goto('/');
  const lock = page.getByRole('link', { name: 'Todo ocurre en tu navegador.' });
  const box = await lock.boundingBox();
  const empty = await page.locator('.empty').boundingBox();
  if (!box || !empty) throw new Error('Sin caja');
  expect(box.width).toBeLessThan(empty.width / 2);
  await page.mouse.click(empty.x + 4, box.y + box.height / 2);
  await expect(page).not.toHaveURL(/\/privacidad\/$/);
  await page.mouse.click(box.x + box.width / 2, box.y - 10);
  await expect(page).toHaveURL(/\/privacidad\/$/);
});

test('the top bar links the privacy page on desktop only', async ({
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
  await expect(link).toHaveAttribute('href', '/privacidad/');
  await link.click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Privacidad',
  );
});

test('the save question links the privacy page', async ({ page }) => {
  await page.goto('/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  const prompt = page.getByRole('region', { name: 'Guardar la calidad' });
  // Texto de la ADR 0026.
  await expect(prompt).toContainText('. Puedes borrarla en Privacidad.');
  await expect(
    prompt.getByRole('link', { name: 'Privacidad' }),
  ).toHaveAttribute('href', '/privacidad/');
});

// La pregunta en inglés, con el texto de la ADR 0026.
test('the save question is short in English too', async ({ page }) => {
  await page.goto('/en/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(photo);
  const prompt = page.getByRole('region', { name: 'Save the quality' });
  await expect(prompt).toContainText(
    'and you can use Contour offline. If not, it downloads on every visit. While you decide, we keep removing the background. You can delete it in Privacy.',
  );
  await expect(prompt.getByRole('link', { name: 'Privacy' })).toHaveAttribute(
    'href',
    '/en/privacy/',
  );
});

test('serves the third-party licenses as text', async ({ request }) => {
  const response = await request.get('/licencias.txt');
  expect(response.status()).toBe(200);
  // Sin charset, el navegador lo lee como windows-1252 (revisión final).
  expect(response.headers()['content-type']).toBe('text/plain; charset=utf-8');
  const body = await response.text();
  expect(body).toContain('onnxruntime-web');
  expect(body).toContain('MODNet');
  expect(body).toBe(readFileSync('THIRD_PARTY_LICENSES', 'utf8'));
});

test('shows the accents of the licenses in the browser', async ({ page }) => {
  await page.goto('/licencias.txt');
  await expect(page.locator('body')).toContainText(
    'Contour distribuye el código',
  );
});

// El aviso antes de salir a Privacidad con fotos cargadas (#80, decisión del
// usuario). Con `?fake=slow` la foto queda procesando: hay progreso que perder.
test.describe('leaving with photos', () => {
  const leaveDialog = (page: Page) =>
    page.getByRole('dialog', { name: '¿Salir a Privacidad?' });
  const saveLink = (page: Page) =>
    page
      .getByRole('region', { name: 'Guardar la calidad' })
      .getByRole('link', { name: 'Privacidad' });
  const loadPhoto = async (page: Page) => {
    await page.goto('/?fake=slow');
    await page.locator('main input[type="file"]').first().setInputFiles(photo);
    await expect(saveLink(page)).toBeVisible();
  };
  const photoShown = (page: Page) =>
    page.getByRole('heading', { name: 'retrato.png' });

  test('asks first, and Quedarme keeps everything', async ({ page }) => {
    await loadPhoto(page);
    await saveLink(page).click();
    await expect(leaveDialog(page)).toBeVisible();
    await expect(leaveDialog(page)).toContainText(
      'Se perderán tus fotos y todo su progreso, también las que están en cola.',
    );
    await expect(page).toHaveURL(/\/\?fake=slow$/);
    await leaveDialog(page).getByRole('button', { name: 'Quedarme' }).click();
    await expect(leaveDialog(page)).toBeHidden();
    await expect(photoShown(page)).toBeAttached();
    await expect(saveLink(page)).toBeFocused();
  });

  test('Esc closes the warning and returns the focus', async ({ page }) => {
    await loadPhoto(page);
    await saveLink(page).click();
    await expect(leaveDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(leaveDialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/\?fake=slow$/);
    await expect(saveLink(page)).toBeFocused();
  });

  test('Salir goes without a second warning, and back works', async ({
    page,
  }) => {
    const browserDialogs: string[] = [];
    page.on('dialog', async (dialog) => {
      browserDialogs.push(dialog.type());
      await dialog.accept();
    });
    await loadPhoto(page);
    await saveLink(page).click();
    await leaveDialog(page).getByRole('button', { name: 'Salir' }).click();
    await expect(page).toHaveURL(/\/privacidad\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Privacidad',
    );
    expect(browserDialogs).toEqual([]);
    // Al volver, la página arranca limpia o vuelve tal cual, sin el aviso
    // abierto (el fixture falla con cualquier error).
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(leaveDialog(page)).toHaveCount(0);
  });

  test('a modified click opens another tab without asking', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Sin Ctrl en el celular');
    await loadPhoto(page);
    const opened = page.context().waitForEvent('page');
    await page
      .getByRole('banner')
      .getByRole('link', { name: 'Privacidad' })
      .click({ modifiers: ['ControlOrMeta'] });
    await (await opened).close();
    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/\?fake=slow$/);
    await expect(photoShown(page)).toBeAttached();
  });

  test('has no accessibility violations with the warning', async ({ page }) => {
    await loadPhoto(page);
    await saveLink(page).click();
    await expect(leaveDialog(page)).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations).toEqual([]);
  });

  // Revisión final: el foco parte en la opción que no borra nada.
  test('starts with the focus on Quedarme', async ({ page }) => {
    await loadPhoto(page);
    await saveLink(page).focus();
    await page.keyboard.press('Enter');
    await expect(
      leaveDialog(page).getByRole('button', { name: 'Quedarme' }),
    ).toBeFocused();
  });

  test('a click on the backdrop closes the warning', async ({ page }) => {
    await loadPhoto(page);
    await saveLink(page).click();
    await expect(leaveDialog(page)).toBeVisible();
    await page.mouse.click(5, 5);
    await expect(leaveDialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/\?fake=slow$/);
  });

  // Revisión final: con la red lenta, "Quedarme" después de "Salir" detiene
  // la salida y vuelve a encender el aviso del navegador.
  test('Quedarme after Salir stops the way out', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/privacidad/', async (route) => {
      await held;
      await route.continue().catch(() => {});
    });
    await loadPhoto(page);
    await saveLink(page).click();
    const stopped = page.waitForEvent('requestfailed', (request) =>
      request.url().endsWith('/privacidad/'),
    );
    // Sin esperar la navegación: queda retenida hasta `release()`. Esc
    // cierra por el mismo camino que "Quedarme" (`onclose`).
    await leaveDialog(page)
      .getByRole('button', { name: 'Salir' })
      .click({ noWaitAfter: true });
    await page.keyboard.press('Escape');
    await stopped;
    release();
    await expect(page).toHaveURL(/\/\?fake=slow$/);
    await expect(photoShown(page)).toBeAttached();
    // El aviso del navegador vuelve a estar activo.
    const asks = await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(asks).toBe(true);
  });

  test('a Shift click opens another window without asking', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Sin Mayús en el celular');
    await loadPhoto(page);
    const opened = page.context().waitForEvent('page');
    await page
      .getByRole('banner')
      .getByRole('link', { name: 'Privacidad' })
      .click({ modifiers: ['Shift'] });
    await (await opened).close();
    await expect(leaveDialog(page)).toHaveCount(0);
    await expect(photoShown(page)).toBeAttached();
  });

  // Si otra pestaña responde la pregunta de "Guardar", el enlace tocado
  // desaparece: al cerrar el aviso, el foco va al título de la foto y no al
  // principio de la página (WCAG 2.4.3).
  test('returns the focus to the photo if the link is gone', async ({
    page,
    context,
  }) => {
    await loadPhoto(page);
    await saveLink(page).click();
    await expect(leaveDialog(page)).toBeVisible();
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() =>
      localStorage.setItem('contour:save-model', 'no'),
    );
    await expect(saveLink(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(leaveDialog(page)).toBeHidden();
    await expect(photoShown(page)).toBeFocused();
  });

  // Playwright no deja probar el bfcache de verdad: se simula el `pageshow`
  // con que el navegador devuelve la página guardada en memoria.
  test('a page restored by back shows no warning and asks again', async ({
    page,
  }) => {
    // Un 204 cancela la navegación: la página se queda con `leaving` puesto,
    // como la que el navegador guarda en memoria al salir.
    await page.route('**/privacidad/', (route) =>
      route.fulfill({ status: 204 }),
    );
    await loadPhoto(page);
    await saveLink(page).click();
    const answered = page.waitForResponse('**/privacidad/');
    await leaveDialog(page)
      .getByRole('button', { name: 'Salir' })
      .click({ noWaitAfter: true });
    await answered;
    const asks = await page.evaluate(() => {
      window.dispatchEvent(
        new PageTransitionEvent('pageshow', { persisted: true }),
      );
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    await expect(leaveDialog(page)).toHaveCount(0);
    expect(asks).toBe(true);
  });
});
