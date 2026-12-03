import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { webManifest } from '../src/ui/web-manifest.ts';

// Íconos de la app instalada y del favicon (#72,
// docs/specs/2026-12-03-instalar.md, "Manifest e íconos"). Los genera
// scripts/icons.ts y quedan versionados en public/icons/.
const ICONS = [
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/icon-maskable-512.png', 512],
  ['public/icons/apple-touch-icon.png', 180],
] as const;

// Ancho y alto del IHDR, el primer bloque de todo PNG.
function pngSize(path: string): { width: number; height: number } {
  const data = readFileSync(path);
  expect(data.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

describe('app icons', () => {
  it.each(ICONS)('ships %s at %i px', (path, side) => {
    expect(pngSize(path)).toEqual({ width: side, height: side });
  });

  it.each(ICONS)('keeps %s under 20 KB', (path) => {
    expect(statSync(path).size).toBeLessThanOrEqual(20 * 1024);
  });
});

describe('manifest icons', () => {
  it.each(['es', 'en'] as const)(
    'ships every icon of the %s manifest',
    (lang) => {
      const { icons } = JSON.parse(webManifest(lang)) as {
        icons: { src: string }[];
      };
      for (const { src } of icons)
        expect(existsSync(`public${src}`)).toBe(true);
    },
  );
});
