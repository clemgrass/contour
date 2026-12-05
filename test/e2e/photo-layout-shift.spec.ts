import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';
import { layoutShift } from './layout-shift.ts';

// Elegir fotos no hace saltar la página: el marco de la foto se reserva con
// el tamaño de la cabecera desde el primer cuadro (auditoría visual, V1;
// ADR 0011, CLS ≤ 0,1). `?fake=slow` deja la foto procesándose mientras se
// mide.

const photo = (name: string, mimeType: string) => ({
  name,
  mimeType,
  buffer: readFileSync(`test/fixtures/photos/${name}`),
});

async function choose(page: Page, ...files: ReturnType<typeof photo>[]) {
  await page.goto('/?fake=slow');
  await page.locator('main input[type="file"]').first().setInputFiles(files);
  // Ya se ve una foto: la vista previa o, en la lista del lote en el
  // celular, su miniatura.
  await expect(page.locator('main canvas').first()).toBeVisible();
}

test('choosing one photo does not shift the page', async ({ page }) => {
  await choose(page, photo('photo.png', 'image/png'));
  await expect(page.getByRole('progressbar')).toBeVisible();
  expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
});

test('choosing a batch of 3 does not shift the page', async ({ page }) => {
  await choose(
    page,
    photo('photo.png', 'image/png'),
    photo('figure.png', 'image/png'),
    photo('photo.jpg', 'image/jpeg'),
  );
  expect(await layoutShift(page)).toBeLessThanOrEqual(0.1);
});
