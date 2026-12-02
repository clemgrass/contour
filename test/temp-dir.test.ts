import { existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tempDir } from './temp-dir.ts';

// Los tests corren en orden dentro del archivo: el segundo revisa lo que dejó
// el primero.
describe('tempDir', () => {
  let previous = '';

  it('gives an empty dir under the system temp dir, usable during the test', () => {
    previous = tempDir('contour-temp-');
    expect(previous.startsWith(join(tmpdir(), 'contour-temp-'))).toBe(true);
    writeFileSync(join(previous, 'a.bin'), new Uint8Array(10));
    expect(existsSync(join(previous, 'a.bin'))).toBe(true);
  });

  it('removes the dir, with its files, when the test finishes', () => {
    expect(previous).not.toBe('');
    expect(existsSync(previous)).toBe(false);
  });

  it('gives a different dir on each call', () => {
    expect(tempDir('contour-temp-')).not.toBe(tempDir('contour-temp-'));
  });
});
