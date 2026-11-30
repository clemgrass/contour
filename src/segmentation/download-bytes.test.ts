import { expect, it } from 'vitest';
import { MANIFEST } from '../model';
import { downloadBytes } from './index';

// El tamaño de la pregunta de guardar sale del manifiesto (ADR 0023).
const bytesOf = (ids: (keyof typeof MANIFEST.files)[]) =>
  ids
    .flatMap((id) => MANIFEST.files[id].chunks)
    .reduce((sum, chunk) => sum + chunk.bytes, 0);

it('sums the chunks of each quality', () => {
  expect(downloadBytes('fast')).toBe(bytesOf(['modnet']));
  expect(downloadBytes('normal')).toBe(bytesOf(['graph512', 'weights']));
  expect(downloadBytes('detail')).toBe(bytesOf(['graph1024', 'weights']));
  expect(downloadBytes('normal')).toBeGreaterThan(70 * 2 ** 20);
});
