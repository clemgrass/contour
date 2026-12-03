import { expect, it } from 'vitest';
import { createBatch } from './batch.svelte';

// El prerender (scripts/prerender.ts) crea el lote en Node, sin `window`
// (#52: el listener de `online` rompió el build).
it('creates a batch without window, as the prerender does', () => {
  expect(typeof window).toBe('undefined');
  const batch = createBatch({
    readPhoto: () => Promise.reject(new Error('sin fotos')),
    loadSegmenter: () => Promise.resolve(null),
    createComposer: () => {
      throw new Error('sin composer');
    },
  });
  expect(batch.items).toEqual([]);
  expect(batch.paused).toBe(false);
});
