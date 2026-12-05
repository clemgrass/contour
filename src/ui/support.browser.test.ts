import { expect, it } from 'vitest';
import { missingFeatures, moduleWorkers } from './support';

it('Chromium supports module workers, detected without a request', () => {
  const before = performance.getEntriesByType('resource').length;
  expect(moduleWorkers()).toBe(true);
  expect(performance.getEntriesByType('resource')).toHaveLength(before);
});

it('Chromium has everything Contour needs', () => {
  expect(missingFeatures()).toEqual([]);
});
