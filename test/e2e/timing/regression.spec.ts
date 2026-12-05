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
  await expect
    .poll(async () =>
      (await readTimings(page)).samples.some((s) => s.interactionId > 0),
    )
    .toBe(true);
  const timings = await readTimings(page);
  const worst = worstMainThread(timings.samples, timings.frames);
  console.log(
    `Hilo principal: ${Math.round(worst?.latency ?? 0)} ms · INP completo: ${worst ? breakdown(worst.sample) : '-'}`,
  );
  return worst;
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
  const worst = await worstAfterClicks(page);
  expect(worst?.latency ?? 0).toBeGreaterThan(200);
});

test('detects a click that makes the next frame lay out a lot', async ({
  page,
}) => {
  await collectTimings(page);
  // No lee `offsetHeight`: el estilo y el layout los hace el cuadro, fuera
  // del handler.
  await page.addInitScript(() => {
    document.addEventListener('click', () => {
      const box = document.createElement('div');
      for (let i = 0; i < 20_000; i++) {
        const node = document.createElement('div');
        node.textContent = `x${i}`;
        node.style.cssText = `display:inline-block;padding:${i % 7}px`;
        box.append(node);
      }
      document.body.append(box);
    });
  });
  const worst = await worstAfterClicks(page);
  expect(worst?.latency ?? 0).toBeGreaterThan(200);
});
