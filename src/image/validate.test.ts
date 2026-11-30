import { describe, expect, it } from 'vitest';
import { checkHeader, MAX_BYTES, MAX_PIXELS, readPhoto } from './read-photo';

// Orden de la spec de la app ("Entrada"): tipo, peso, megapíxeles. Nada se
// decodifica antes de pasar los tres.

const png = (width: number, height: number) => {
  const head = new Uint8Array(33);
  head.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(head.buffer);
  view.setUint32(8, 13);
  head.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
  view.setUint32(16, width);
  view.setUint32(20, height);
  return head;
};
const heic = new Uint8Array([
  0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0,
]);

describe('checkHeader', () => {
  it('accepts a photo within the limits', () => {
    expect(checkHeader(png(4000, 3000), 5_000_000)).toEqual({
      ok: true,
      value: { type: 'png', width: 4000, height: 3000 },
    });
  });

  it('checks the type before anything else', () => {
    const text = new TextEncoder().encode('no soy una foto, soy texto');
    expect(checkHeader(text, MAX_BYTES + 1)).toEqual({
      ok: false,
      error: { kind: 'unsupported-type', heic: false },
    });
    expect(checkHeader(heic, 10)).toEqual({
      ok: false,
      error: { kind: 'unsupported-type', heic: true },
    });
  });

  it('checks the weight before the megapixels', () => {
    expect(checkHeader(png(9000, 9000), MAX_BYTES + 1)).toEqual({
      ok: false,
      error: { kind: 'too-large' },
    });
  });

  it('accepts exactly 100 MB and rejects one byte more', () => {
    expect(checkHeader(png(10, 10), MAX_BYTES).ok).toBe(true);
    expect(checkHeader(png(10, 10), MAX_BYTES + 1).ok).toBe(false);
  });

  it('accepts exactly 50 MP and rejects one pixel more', () => {
    expect(MAX_PIXELS).toBe(50_000_000);
    expect(checkHeader(png(10_000, 5_000), 10).ok).toBe(true);
    expect(checkHeader(png(5_000_001, 10), 10)).toEqual({
      ok: false,
      error: { kind: 'too-large', megapixels: 50 },
    });
  });

  it('rounds the megapixels it reports', () => {
    expect(checkHeader(png(9000, 7100), 10)).toEqual({
      ok: false,
      error: { kind: 'too-large', megapixels: 64 },
    });
  });

  it('fails as damaged when the header has no size', () => {
    expect(checkHeader(png(10, 10).subarray(0, 20), 10)).toEqual({
      ok: false,
      error: { kind: 'decode-failed' },
    });
  });
});

describe('readPhoto', () => {
  it('fails as damaged when the file cannot be read', async () => {
    // Como una carpeta soltada en Chrome: leerla rechaza.
    const unreadable = {
      name: 'carpeta',
      size: 0,
      slice: () => ({
        arrayBuffer: () =>
          Promise.reject(new DOMException('gone', 'NotReadableError')),
      }),
    } as unknown as File;
    expect(await readPhoto(unreadable)).toEqual({
      ok: false,
      error: { kind: 'decode-failed' },
    });
  });
});
