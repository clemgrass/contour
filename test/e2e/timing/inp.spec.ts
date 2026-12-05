import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { collectTimings, readTimings } from './collect.ts';
import { breakdown, worstInteraction, worstMainThread } from './inp.ts';

// INP ≤ 200 ms también durante un lote (ADR 0011), medido en el hilo
// principal de la página: del toque al fin del trabajo de su cuadro, con
// script, estilo y layout, sin el raster ni la composición
// (docs/specs/2026-12-04-inp-hilo-principal.md). Chromium headless pinta por
// software y comparte eso con cualquier otro navegador de la máquina; un
// celular real lo hace con GPU. El peor INP completo queda en el registro.
//
// Corre en el proyecto `timing`, después de los demás y sin otros navegadores
// en paralelo (playwright.config.ts). Para probarlo con carga externa:
// test/e2e/timing/painter.ts.

const buffer = readFileSync('test/fixtures/photos/photo.png');
const photos = (...names: string[]) =>
  names.map((name) => ({ name, mimeType: 'image/png', buffer }));
const column = (page: Page) =>
  page.getByRole('complementary', { name: 'Lote' });
const row = (page: Page, name: string) =>
  page.getByRole('button', {
    name: new RegExp(`^${name.replace('.', '\\.')}`),
  });

test('keeps INP under 200 ms during a batch of 10', async ({ page }) => {
  test.setTimeout(90_000);
  await collectTimings(page);
  await page.goto('/?fake=slow');
  const names = Array.from({ length: 10 }, (_, i) => `${'abcdefghij'[i]}.png`);
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles(photos(...names));

  // Mientras avanza: tocar filas y cambiar el fondo, que recompone las listas.
  const swatches = ['Blanco', 'Negro', 'Gris claro', 'Transparente'];
  for (let done = 1; done <= 3; done++) {
    await expect(column(page).getByText(`${done} de 10 listas`)).toBeVisible({
      timeout: 15_000,
    });
    for (const name of names.slice(0, 4)) await row(page, name).click();
    await row(page, 'a.png').click();
    for (const swatch of swatches) {
      await page.getByRole('radio', { name: swatch }).check();
    }
    // "Guardar todo" arma el ZIP en el hilo principal: solo junta Blobs.
    const download = page.waitForEvent('download');
    // "Guardar todo", no el "Guardar" de la pregunta de la calidad.
    await page.getByRole('button', { name: /^Guardar \d/ }).click();
    await download;
  }

  const { samples, frames } = await readTimings(page);
  const worst = worstMainThread(samples, frames);
  // Si falla, dice dónde se fue el tiempo. La peor por INP completo puede ser
  // otra interacción: una regresión de pintado se ve aquí aunque no se
  // asserte.
  const slowest = worstInteraction(samples);
  const none = 'ninguna interacción sobre 16 ms';
  console.log(
    [
      `Hilo principal: ${Math.round(worst?.latency ?? 0)} ms (${worst ? breakdown(worst.sample) : none})`,
      `Peor INP completo: ${slowest ? breakdown(slowest) : none}`,
    ].join('\n'),
  );
  expect(worst?.latency ?? 0).toBeLessThanOrEqual(200);
});
