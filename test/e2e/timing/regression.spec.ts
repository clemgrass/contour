import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures.ts';
import { collectTimings, readTimings } from './collect.ts';
import { breakdown, worstMainThread } from './inp.ts';

// La medida del INP detecta una regresión real (#69,
// docs/specs/2026-12-04-inp-hilo-principal.md): cada test la provoca a
// propósito con un `click` extra en la página.

// Dos cuadros: los eventos y los cuadros largos ya se informaron.
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );

async function clickQualities(page: Page) {
  await page.goto('/');
  const radios = page.getByRole('radio');
  await expect(radios).toHaveCount(3);
  for (let i = 0; i < 6; i++) {
    await radios.nth(i % 3).click();
    await frames(page);
  }
}

async function worstAfterClicks(page: Page) {
  await clickQualities(page);
  const timings = await readTimings(page);
  const worst = worstMainThread(timings.samples, timings.frames);
  console.log(
    `Hilo principal: ${Math.round(worst?.latency ?? 0)} ms (${worst ? breakdown(worst.sample) : '-'})`,
  );
  return { worst, samples: timings.samples };
}

test('detects a click handler that blocks the main thread', async ({
  page,
}) => {
  await collectTimings(page);
  await page.addInitScript(() => {
    document.addEventListener('click', () => {
      const start = performance.now();
      while (performance.now() - start < 250);
    });
  });
  const { worst } = await worstAfterClicks(page);
  expect(worst?.latency ?? 0).toBeGreaterThan(200);
});

test('detects a click that makes the next frame lay out a lot', async ({
  page,
}) => {
  await collectTimings(page);
  // 50.000 nodos creados al cargar. El clic solo cambia el tamaño de letra
  // del contenedor y no lee el layout: el estilo y el layout de todos los
  // nodos los hace el cuadro siguiente, fuera del handler. Es un contador y no
  // un toggle: un clic en la etiqueta dispara dos `click` (etiqueta y radio),
  // y un toggle doble no cambia nada.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const box = document.createElement('div');
      box.id = 'heavy';
      for (let i = 0; i < 50_000; i++) {
        const node = document.createElement('div');
        node.textContent = `x${i}`;
        // Por CSSOM: la CSP no deja agregar un <style>.
        node.style.display = 'inline-block';
        box.append(node);
      }
      document.body.append(box);
      let clicks = 0;
      document.addEventListener('click', () => {
        box.style.fontSize = `${12 + (++clicks % 5)}px`;
      });
    });
  });
  const { worst, samples } = await worstAfterClicks(page);
  expect(worst?.latency ?? 0).toBeGreaterThan(200);
  // El tiempo está en el cuadro, no en los handlers: sin Long Animation
  // Frames, la medida no lo vería.
  const longestHandler = Math.max(
    ...samples
      .filter((s) => s.interactionId > 0)
      .map((s) => s.processingEnd - s.processingStart),
  );
  expect(longestHandler).toBeLessThan(50);
});
