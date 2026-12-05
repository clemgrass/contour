import { expect, test } from '../fixtures.ts';
import { collectTimings, readTimings } from './collect.ts';
import { worstMainThread } from './inp.ts';

// readTimings incluye la última interacción aunque se lea apenas termina
// (revisión final del #69): el navegador informa los eventos y los cuadros
// largos después de pintar, y sin esperar ese cuadro la medida la perdía.
test('reads the last interaction right after it happens', async ({ page }) => {
  await collectTimings(page);
  await page.addInitScript(() => {
    document.addEventListener('click', () => {
      const start = performance.now();
      while (performance.now() - start < 250);
    });
  });
  await page.goto('/');
  await page.getByRole('radio').first().click();
  const { samples, frames } = await readTimings(page);
  expect(worstMainThread(samples, frames)?.latency ?? 0).toBeGreaterThan(200);
});
