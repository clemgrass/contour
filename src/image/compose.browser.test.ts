import { describe, expect, it } from 'vitest';
import { composeOnto, encodePng, type MaskData } from './compose';
import { createComposer } from './composer';

// Composición del resultado en Chromium real (spec de la app, "Salida").

const W = 100;
const H = 60;

// Una foto de 100 × 60 de un solo color.
function photo(color = '#3a7bd5'): ImageBitmap {
  const canvas = new OffscreenCanvas(W, H);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  context.fillStyle = color;
  context.fillRect(0, 0, W, H);
  return canvas.transferToImageBitmap();
}

// Máscara de 20 × 20: una elipse opaca al centro, transparente afuera.
function mask(): MaskData {
  const size = 20;
  const alpha = new Uint8ClampedArray(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot((x + 0.5 - 10) / 6, (y + 0.5 - 10) / 6);
      alpha[y * size + x] = r < 1 ? 255 : 0;
    }
  }
  return { width: size, height: size, alpha };
}

function pixel(canvas: OffscreenCanvas, x: number, y: number): number[] {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  return [...context.getImageData(x, y, 1, 1).data];
}

// Los bloques de un PNG, en orden.
async function pngChunks(blob: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const chunks: string[] = [];
  for (let offset = 8; offset < bytes.length;) {
    const length = view.getUint32(offset);
    chunks.push(String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)));
    offset += 12 + length;
  }
  return chunks;
}

const pngSize = async (blob: Blob) => {
  const view = new DataView(await blob.arrayBuffer());
  return [view.getUint32(16), view.getUint32(20)];
};

// Un JPEG del canvas con un APP1 Exif inyectado: orientación `orientation`
// y un tag de GPS (latitud "S"), como una foto de celular.
async function jpegWithExif(orientation: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(W, H);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  context.fillStyle = '#c0392b';
  context.fillRect(0, 0, W, H);
  const jpeg = new Uint8Array(
    await (await canvas.convertToBlob({ type: 'image/jpeg' })).arrayBuffer(),
  );
  const tiff = new Uint8Array(56);
  const view = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]); // "II", 42
  view.setUint32(4, 8, true); // IFD0
  view.setUint16(8, 2, true);
  view.setUint16(10, 0x0112, true); // Orientation, SHORT
  view.setUint16(12, 3, true);
  view.setUint32(14, 1, true);
  view.setUint16(18, orientation, true);
  view.setUint16(22, 0x8825, true); // GPSInfo, LONG
  view.setUint16(24, 4, true);
  view.setUint32(26, 1, true);
  view.setUint32(30, 38, true);
  view.setUint16(38, 1, true); // GPS IFD
  view.setUint16(40, 0x0001, true); // GPSLatitudeRef, ASCII
  view.setUint16(42, 2, true);
  view.setUint32(44, 2, true);
  tiff.set([0x53, 0x00], 48); // "S"
  const header = new Uint8Array([
    0xff, 0xe1, 0, 0, 0x45, 0x78, 0x69, 0x66, 0, 0,
  ]);
  new DataView(header.buffer).setUint16(2, 2 + 6 + tiff.length);
  return new Blob([jpeg.subarray(0, 2), header, tiff, jpeg.subarray(2)], {
    type: 'image/jpeg',
  });
}

describe('composeOnto', () => {
  it('paints exact white outside the subject', () => {
    const canvas = composeOnto(photo(), mask(), {
      kind: 'color',
      color: '#ffffff',
    });
    expect(pixel(canvas, 0, 0)).toEqual([255, 255, 255, 255]);
    expect(pixel(canvas, W - 1, H - 1)).toEqual([255, 255, 255, 255]);
  });

  it('paints exact black outside the subject', () => {
    const canvas = composeOnto(photo(), mask(), {
      kind: 'color',
      color: '#000000',
    });
    expect(pixel(canvas, 0, 0)).toEqual([0, 0, 0, 255]);
  });

  it('keeps the outside transparent and the center opaque', () => {
    const canvas = composeOnto(photo('#3a7bd5'), mask(), {
      kind: 'transparent',
    });
    expect(pixel(canvas, 0, 0)[3]).toBe(0);
    expect(pixel(canvas, W / 2, H / 2)).toEqual([0x3a, 0x7b, 0xd5, 255]);
  });

  it('keeps the size of the photo', () => {
    const canvas = composeOnto(photo(), mask(), { kind: 'transparent' });
    expect([canvas.width, canvas.height]).toEqual([W, H]);
  });
});

describe('encodePng', () => {
  it('encodes a PNG with only IHDR, IDAT and IEND', async () => {
    const source = await createImageBitmap(await jpegWithExif(1));
    const png = await encodePng(
      composeOnto(source, mask(), { kind: 'color', color: '#ffffff' }),
    );
    const chunks = await pngChunks(png);
    expect(new Set(chunks)).toEqual(new Set(['IHDR', 'IDAT', 'IEND']));
  });
});

describe('createComposer', () => {
  it('composes through the worker, following the EXIF orientation', async () => {
    const composer = createComposer();
    const file = new File([await jpegWithExif(6)], 'girada.jpg');
    const result = await composer.compose(
      file,
      mask(),
      { kind: 'color', color: '#ffffff' },
      50,
    );
    composer.dispose();
    if (!result.ok) throw new Error('El worker falló');
    // Orientación 6: la foto de 100 × 60 se ve de 60 × 100.
    expect([result.value.width, result.value.height]).toEqual([H, W]);
    expect(await pngSize(result.value.png)).toEqual([H, W]);
    expect(await pngChunks(result.value.png)).not.toContain('eXIf');
    expect(
      Math.max(result.value.preview.width, result.value.preview.height),
    ).toBe(50);
    result.value.preview.close();
  });

  it('accepts a background from reactive state', async () => {
    // El estado de Svelte entrega un Proxy, y postMessage no puede clonarlo.
    const composer = createComposer();
    const reactive = new Proxy(
      { kind: 'color', color: '#ffffff' } as const,
      {},
    );
    const result = await composer.compose(
      new File([await jpegWithExif(1)], 'a.jpg'),
      mask(),
      reactive,
      50,
    );
    composer.dispose();
    expect(result.ok).toBe(true);
    if (result.ok) result.value.preview.close();
  });

  it('fails as unexpected when the file is not an image', async () => {
    const composer = createComposer();
    const result = await composer.compose(
      new File([new Uint8Array(10)], 'nada.png'),
      mask(),
      { kind: 'transparent' },
      50,
    );
    composer.dispose();
    expect(result).toEqual({ ok: false, error: { kind: 'unexpected' } });
  });
});

describe('createComposer, when it stops', () => {
  it('answers pending requests as unexpected on dispose', async () => {
    const composer = createComposer();
    const pending = composer.compose(
      new File([await jpegWithExif(1)], 'a.jpg'),
      mask(),
      { kind: 'transparent' },
      50,
    );
    composer.dispose();
    expect(await pending).toEqual({ ok: false, error: { kind: 'unexpected' } });
  });
});
