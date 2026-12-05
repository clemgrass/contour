import { readFileSync, writeFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

// Entrada de fotos y procesamiento con FakeSegmenter, en el build de pruebas
// (docs/specs/2026-11-29-entrada-fotos.md).

const PHOTOS = 'test/fixtures/photos';
const photo = (name: string) => ({
  name,
  mimeType: 'application/octet-stream',
  buffer: readFileSync(`${PHOTOS}/${name}`),
});

// PNG con IHDR válido de `width` × `height` y el resto en `filler`.
function pngHeader(
  width: number,
  height: number,
  filler = 0x5a,
): Buffer<ArrayBuffer> {
  const bytes = Buffer.alloc(200, filler);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(13, 8);
  bytes.write('IHDR', 12, 'latin1');
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

const chooser = (page: Page) => page.locator('input[type="file"]');

// Instala el reloj de Playwright y lo deja en pausa después de cargar: así el
// fake solo avanza con runFor y el test no depende del tiempo real.
async function openPaused(page: Page, path: string) {
  await page.clock.install();
  await page.goto(path);
  // Con margen: entre leer la hora y pausar pasa tiempo real, y Playwright
  // no pausa en el pasado. La foto se elige después, así que este segundo
  // solo avanza la carga de la página.
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 1000);
}

async function pick(page: Page, file: ReturnType<typeof photo>) {
  await chooser(page).setInputFiles(file);
}

// "Agregar fotos" alineado con la columna (V10), sin que el botón ni su
// anillo de foco (2 px de borde y 2 de separación) salgan de la pantalla.
test('Agregar fotos stays inside the screen', async ({ page }) => {
  await page.goto('/?fake=slow');
  await pick(page, photo('photo.png'));
  const add = page.getByRole('button', { name: 'Agregar fotos' });
  await expect(add).toBeVisible();
  const box = await add.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(4);
});

test('picks a photo and reaches ready', async ({ page }) => {
  await page.goto('/');
  await pick(page, photo('photo.png'));
  await expect(page.getByText('Quitando el fondo de photo.png')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Descargar PNG' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeVisible();
});

test('shows the download of the quality the first time', async ({ page }) => {
  await page.goto('/');
  await pick(page, photo('photo.webp'));
  await expect(
    page.getByText(/Descargando la calidad (Normal|Rápido)/),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Descargar PNG' }),
  ).toBeVisible();
});

test('names the quality without a size before the download starts', async ({
  page,
}) => {
  await openPaused(page, '/?fake=slow');
  await pick(page, photo('photo.png'));
  await expect(
    page.getByText(/^Descargando la calidad (Normal|Rápido)$/),
  ).toBeVisible();
  await expect(page.getByText(/0 de 0 MB/)).toHaveCount(0);
});

test('drops a photo on the page', async ({ page }) => {
  await page.goto('/');
  const bytes = [...readFileSync(`${PHOTOS}/photo.jpg`)];
  const transfer = await page.evaluateHandle((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(data)], 'arrastrada.jpg', {
        type: 'image/jpeg',
      }),
    );
    return transfer;
  }, bytes);
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: transfer });
  await expect(page.getByText('Suelta para agregar')).toBeVisible();
  await page.dispatchEvent('body', 'drop', { dataTransfer: transfer });
  await expect(page.getByText('Suelta para agregar')).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Descargar PNG' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 1, name: 'arrastrada.jpg' }),
  ).toBeVisible();
});

test('ignores a drop without files', async ({ page }) => {
  await page.goto('/');
  const transfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'https://example.com/foto.jpg');
    return transfer;
  });
  // Arrastrar texto no muestra el aviso de soltar.
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: transfer });
  await expect(page.getByText('Suelta para agregar')).toBeHidden();
  // Soltarlo se cancela: el navegador no navega al enlace.
  const prevented = await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData('text/uri-list', 'https://example.com/foto.jpg');
    const event = new DragEvent('drop', {
      dataTransfer: data,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(prevented).toBe(true);
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeVisible();
});

test('hides the drop hint when the drag leaves without a drop', async ({
  page,
}) => {
  await openPaused(page, '/');
  const transfer = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(4)], 'x.png'));
    return transfer;
  });
  // Dos entradas (página y un hijo) y ninguna salida: como cuando el
  // elemento bajo el cursor desaparece en medio del arrastre.
  await page.dispatchEvent('body', 'dragenter', { dataTransfer: transfer });
  await page.dispatchEvent('main', 'dragenter', { dataTransfer: transfer });
  await expect(page.getByText('Suelta para agregar')).toBeVisible();
  await page.clock.runFor(1000);
  await expect(page.getByText('Suelta para agregar')).toBeHidden();
});

test('keeps the chosen quality after starting over', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 4 }),
  );
  await page.goto('/');
  await expect(page.getByRole('radio', { name: /^Rápido/ })).toBeChecked();
  await page.getByRole('radio', { name: /^Normal/ }).check();
  await pick(page, photo('photo.png'));
  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  await expect(page.getByRole('radio', { name: /^Normal/ })).toBeChecked();
});

test('moves focus with the view', async ({ page }) => {
  await page.goto('/');
  await pick(page, photo('photo.png'));
  // Al entrar, el foco va al título de la vista de la foto.
  await expect(
    page.getByRole('heading', { level: 1, name: 'photo.png' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
  // Al volver, a "Elegir fotos", para seguir desde ahí.
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeFocused();
});

test('shows progress and cancels without the photo coming back', async ({
  page,
}) => {
  await openPaused(page, '/?fake=slow');
  await pick(page, photo('photo.png'));
  const bar = page.getByRole('progressbar');
  await expect(bar).toBeVisible();
  // El fake ya programó la descarga: recién ahora se adelanta el reloj.
  await expect(page.getByText(/^Descargando la calidad/)).toBeVisible();
  await page.clock.runFor(1500);
  await expect(bar).not.toHaveAttribute('aria-valuenow', '0');
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(
    page.getByRole('button', { name: 'Elegir fotos' }),
  ).toBeVisible();
  // El fake terminaría después: su resultado se descarta.
  await page.clock.runFor(10_000);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Descargar PNG' })).toHaveCount(
    0,
  );
});

test.describe('input errors', () => {
  const cases: [
    string,
    { name: string; buffer: Buffer<ArrayBuffer> },
    string,
  ][] = [
    [
      'HEIC',
      {
        name: 'IMG_0001.HEIC',
        buffer: Buffer.concat([
          Buffer.from([0, 0, 0, 24]),
          Buffer.from('ftypheic', 'latin1'),
          Buffer.alloc(16),
        ]),
      },
      'Esta foto es HEIC. Expórtala como JPEG y vuelve a intentarlo.',
    ],
    [
      'a text file named .jpg',
      { name: 'foto.jpg', buffer: Buffer.from('no soy una foto, soy texto') },
      'Formato no compatible. Usa JPEG, PNG o WebP.',
    ],
    [
      'more than 50 MP',
      { name: 'enorme.png', buffer: pngHeader(9000, 9000) },
      'La foto es muy grande (81 MP). El máximo es 50 MP.',
    ],
    [
      'a damaged PNG',
      { name: 'rota.png', buffer: pngHeader(10, 10) },
      'No se pudo abrir la foto. Puede estar dañada.',
    ],
  ];

  for (const [label, file, message] of cases) {
    test(`explains ${label}`, async ({ page }) => {
      await page.goto('/');
      await pick(page, { ...file, mimeType: 'application/octet-stream' });
      await expect(page.getByRole('alert')).toHaveText(message);
      // La foto no se pudo leer: no queda un marco vacío sobre el mensaje.
      await expect(page.locator('canvas')).toHaveCount(0);
      // Con una sola foto, la acción se llama como en el resultado: "Quitar"
      // queda para el lote (auditoría visual, V11).
      await expect(page.getByRole('button', { name: 'Quitar' })).toHaveCount(0);
      await page.getByRole('button', { name: 'Empezar de nuevo' }).click();
      await expect(
        page.getByRole('button', { name: 'Elegir fotos' }),
      ).toBeVisible();
    });
  }

  // En el lote, la foto con error se quita sola: ahí sí dice "Quitar" (V11).
  test('a failed photo in a batch offers Quitar', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'En el celular el lote abre primero la lista');
    await page.goto('/');
    await chooser(page).setInputFiles([
      {
        name: 'rota.png',
        buffer: pngHeader(10, 10),
        mimeType: 'application/octet-stream',
      },
      photo('photo.png'),
    ]);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Empezar de nuevo' }),
    ).toHaveCount(0);
    await page.getByRole('button', { name: 'Quitar' }).click();
    await expect(page.getByText('photo.png').first()).toBeVisible();
  });

  test('explains more than 100 MB', async ({ page }, testInfo) => {
    // Playwright no acepta búferes de más de 50 MB: va como archivo, en la
    // carpeta de salida del test (test-results/, fuera de git).
    const heavy = Buffer.alloc(100_000_001);
    heavy.set([0xff, 0xd8, 0xff, 0xe0]);
    const path = testInfo.outputPath('pesada.jpg');
    writeFileSync(path, heavy);
    await page.goto('/');
    await chooser(page).setInputFiles(path);
    await expect(page.getByRole('alert')).toHaveText(
      'La foto pesa más de 100 MB. El máximo es 100 MB.',
    );
  });
});

test('shows the file name as text', async ({ page }) => {
  await page.goto('/');
  await pick(page, { ...photo('photo.png'), name: '<b>x</b>.png' });
  await expect(
    page.getByText('Quitando el fondo de <b>x</b>.png'),
  ).toBeVisible();
  await expect(page.locator('b', { hasText: 'x' })).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`has no accessibility violations while processing and on error (${scheme})`, async ({
    page,
  }) => {
    const axe = () =>
      new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
    await page.emulateMedia({ colorScheme: scheme });
    await openPaused(page, '/?fake=slow');
    await pick(page, photo('photo.png'));
    await expect(page.getByRole('progressbar')).toBeVisible();
    // axe usa temporizadores: con el reloj en pausa no termina. El fake
    // lento deja segundos de procesamiento por delante.
    await page.clock.resume();
    expect((await axe()).violations).toEqual([]);

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await pick(page, {
      name: 'rota.png',
      mimeType: 'image/png',
      buffer: pngHeader(10, 10),
    });
    await expect(page.getByRole('alert')).toBeVisible();
    expect((await axe()).violations).toEqual([]);
  });
}
