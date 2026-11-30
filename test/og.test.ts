import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Imágenes de Open Graph (docs/specs/2026-11-29-pantalla-vacia.md). Las
// genera scripts/og.ts y quedan versionadas en public/.
const IMAGES = ['public/og-es.png', 'public/og-en.png'];

// Ancho y alto del IHDR, el primer bloque de todo PNG.
function pngSize(path: string): { width: number; height: number } {
  const data = readFileSync(path);
  expect(data.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

describe('Open Graph images', () => {
  it.each(IMAGES)('ships %s at 1200 × 630', (path) => {
    expect(pngSize(path)).toEqual({ width: 1200, height: 630 });
  });

  it.each(IMAGES)('keeps %s under 150 KB', (path) => {
    expect(statSync(path).size).toBeLessThanOrEqual(150 * 1024);
  });
});
