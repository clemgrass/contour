import { describe, expect, it } from 'vitest';
import { MANIFEST } from './manifest';
import type { ModelFileId } from './types';

// El manifiesto real (docs/specs/2026-11-30-artefactos-modelo.md). Los SHA-256
// y los trozos en disco los revisa scripts/check-model.ts en `pnpm verify`.

const CHUNK_BYTES = 24 * 2 ** 20;
const files = Object.entries(MANIFEST.files);

describe('model manifest', () => {
  it('has the four files, each with a known encoding', () => {
    expect(Object.keys(MANIFEST.files).sort()).toEqual(
      ['graph1024', 'graph512', 'modnet', 'weights'].sort(),
    );
    for (const [, file] of files) {
      expect(['gzip', 'gzip-shuffle16']).toContain(file.encoding);
      expect(file.dir).toBe(file.sha256.slice(0, 8));
    }
    expect(MANIFEST.files.weights.encoding).toBe('gzip-shuffle16');
  });

  it('splits every file in full 24 MiB chunks and a last smaller one', () => {
    for (const [, file] of files) {
      const sizes = file.chunks.map((chunk) => chunk.bytes);
      expect(sizes.length).toBeGreaterThan(0);
      expect(sizes.slice(0, -1).every((size) => size === CHUNK_BYTES)).toBe(
        true,
      );
      expect(sizes.at(-1)).toBeLessThanOrEqual(CHUNK_BYTES);
      for (const chunk of file.chunks) {
        expect(chunk.name).toBe(`${chunk.sha256.slice(0, 16)}.bin`);
      }
    }
  });

  it('names only existing files in each quality', () => {
    const ids = Object.keys(MANIFEST.files) as ModelFileId[];
    expect(Object.keys(MANIFEST.qualities).sort()).toEqual(
      ['detail', 'fast', 'normal'].sort(),
    );
    for (const list of Object.values(MANIFEST.qualities)) {
      expect(list.length).toBeGreaterThan(0);
      for (const id of list) expect(ids).toContain(id);
    }
  });

  it('shares the weights between Normal and Maximum detail', () => {
    expect(MANIFEST.qualities.normal).toContain('weights');
    expect(MANIFEST.qualities.detail).toContain('weights');
    expect(MANIFEST.qualities.fast).not.toContain('weights');
  });
});
