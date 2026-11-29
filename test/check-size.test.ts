import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  INITIAL_BUDGET_BYTES,
  initialAssets,
  measureInitialSize,
} from '../scripts/check-size.ts';

// Bytes que gzip no puede comprimir, siempre los mismos (semilla fija).
function incompressible(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let state = 42;
  for (let i = 0; i < size; i++) {
    // Math.imul: multiplicar en 32 bits sin perder precisión.
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

function makeDist(files: Record<string, string | Uint8Array>): string {
  const dir = mkdtempSync(join(tmpdir(), 'contour-size-'));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
}

const html = (body: string) =>
  `<!doctype html><html><head>${body}</head></html>`;

describe('initialAssets', () => {
  it('lists scripts, modulepreloads and stylesheets once', () => {
    const page = html(
      '<script type="module" crossorigin src="/assets/a.js"></script>' +
        '<link rel="modulepreload" crossorigin href="/assets/b.js">' +
        '<link rel="stylesheet" crossorigin href="/assets/c.css">' +
        '<script type="module" src="/assets/a.js"></script>',
    );
    expect(initialAssets(page)).toEqual([
      'assets/a.js',
      'assets/b.js',
      'assets/c.css',
    ]);
  });

  it('ignores absolute urls', () => {
    const page = html('<script src="https://x.test/a.js"></script>');
    expect(initialAssets(page)).toEqual([]);
  });
});

describe('measureInitialSize', () => {
  it('sums gzip sizes of the initial assets', () => {
    const js = 'console.log("hola");'.repeat(20);
    const css = 'body { color: black; }'.repeat(20);
    const dir = makeDist({
      'index.html': html(
        '<script src="/assets/a.js"></script><link rel="stylesheet" href="/assets/c.css">',
      ),
      'assets/a.js': js,
      'assets/c.css': css,
    });
    const result = measureInitialSize(dir);
    expect(result.files.map((f) => f.path)).toEqual([
      'assets/a.js',
      'assets/c.css',
    ]);
    expect(result.total).toBe(gzipSync(js).length + gzipSync(css).length);
  });

  it('exceeds the budget with 150 KB of incompressible js', () => {
    const dir = makeDist({
      'index.html': html('<script src="/assets/big.js"></script>'),
      'assets/big.js': incompressible(150 * 1024),
    });
    expect(measureInitialSize(dir).total).toBeGreaterThan(INITIAL_BUDGET_BYTES);
  });

  it('fails when a listed asset is missing', () => {
    const dir = makeDist({
      'index.html': html('<script src="/assets/missing.js"></script>'),
    });
    expect(() => measureInitialSize(dir)).toThrow(/assets\/missing\.js/);
  });

  it('fails when index.html loads no script', () => {
    // Si Vite cambia el HTML y la expresión no calza, el total sería 0 y el
    // chequeo pasaría sin medir nada.
    const dir = makeDist({ 'index.html': html('<title>Contour</title>') });
    expect(() => measureInitialSize(dir)).toThrow(/ningún script/);
  });
});
