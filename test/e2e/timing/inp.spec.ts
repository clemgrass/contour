import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { breakdown, worstInteraction, type EventSample } from './inp.ts';

// INP ≤ 200 ms también durante un lote (ADR 0011). Se miden las
// interacciones de la persona con PerformanceObserver mientras el lote
// avanza.
//
// Corre en el proyecto `timing`, después de los demás y sin otros navegadores
// en paralelo (playwright.config.ts): con varios Chromium headless pintando
// por software, la presentación del cuadro sube con la carga de la máquina y
// no con la app (revisión del push del #78).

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
  await page.goto('/?fake=slow');
  await page.evaluate(() => {
    const samples: EventSample[] = [];
    Object.assign(window, { samples });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        const target = entry.target as HTMLElement | null;
        samples.push({
          name: entry.name,
          duration: entry.duration,
          interactionId: entry.interactionId,
          startTime: entry.startTime,
          processingStart: entry.processingStart,
          processingEnd: entry.processingEnd,
          target: `${target?.tagName ?? '-'}:${(target?.textContent ?? '').trim().slice(0, 24)}`,
        });
      }
      // `durationThreshold` es de Event Timing y no está en los tipos de TS.
    }).observe({
      type: 'event',
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
  });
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

  const samples = await page.evaluate(
    () => (window as unknown as { samples: EventSample[] }).samples,
  );
  const worst = worstInteraction(samples);
  // Si falla, dice dónde se fue el tiempo.
  console.log(
    `Peor interacción durante el lote: ${worst ? breakdown(worst) : 'ninguna sobre 16 ms'}`,
  );
  expect(worst?.duration ?? 0).toBeLessThanOrEqual(200);
});
