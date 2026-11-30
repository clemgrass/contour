import { expect, test } from 'vitest';
import { readPhoto } from './read-photo';

// Browser Mode: la decodificación real de Chromium (createImageBitmap).

test('decodes a PNG made on a canvas', async () => {
  const canvas = new OffscreenCanvas(64, 48);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  context.fillStyle = '#0a66d8';
  context.fillRect(0, 0, 64, 48);
  const blob = await canvas.convertToBlob({ type: 'image/png' });
  const result = await readPhoto(new File([blob], 'azul.png'));
  if (!result.ok) throw new Error(`Falló: ${result.error.kind}`);
  expect([result.value.width, result.value.height]).toEqual([64, 48]);
  expect(result.value.name).toBe('azul.png');
  result.value.bitmap.close();
});

test('fails with decode-failed when the data is damaged', async () => {
  // Firma e IHDR válidos (10 × 10) y después basura.
  const bytes = new Uint8Array(200).fill(0x5a);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, 10);
  view.setUint32(20, 10);
  const result = await readPhoto(new File([bytes], 'rota.png'));
  expect(result).toEqual({ ok: false, error: { kind: 'decode-failed' } });
});
