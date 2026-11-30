import { expect, it } from 'vitest';
import { createComposer } from './composer';
import { crc32 } from './crc32';

// El worker de composición real devuelve el CRC-32 del PNG que entrega, para
// armar el ZIP sin leer los PNG en el hilo principal
// (docs/specs/2026-11-30-guardar-todo.md).

it('composer returns the CRC-32 of its PNG', async () => {
  const canvas = new OffscreenCanvas(120, 80);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  context.fillStyle = '#2c3e50';
  context.fillRect(0, 0, 120, 80);
  context.fillStyle = '#e9d7a8';
  context.fillRect(30, 20, 60, 40);
  const file = new File(
    [await canvas.convertToBlob({ type: 'image/png' })],
    'a.png',
    { type: 'image/png' },
  );
  const alpha = new Uint8ClampedArray(12 * 8).fill(255);
  const composer = createComposer();
  try {
    const result = await composer.compose(
      file,
      { width: 12, height: 8, alpha },
      { kind: 'color', color: '#ffffff' },
      64,
    );
    if (!result.ok) throw new Error('No se compuso');
    const bytes = new Uint8Array(await result.value.png.arrayBuffer());
    expect(result.value.crc).toBe(crc32(bytes));
    result.value.preview.close();
  } finally {
    composer.dispose();
  }
});
