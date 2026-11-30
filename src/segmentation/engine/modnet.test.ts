import { describe, expect, it } from 'vitest';
import { modnetInputSize, toInputTensor, toMask } from './modnet';

describe('modnetInputSize', () => {
  it.each([
    [4000, 3000, 672, 512],
    [3000, 4000, 512, 672],
    [512, 512, 512, 512],
    // Más chica que 512: también se agranda.
    [100, 50, 1024, 512],
    // Panorámica: el lado mayor solo se redondea a múltiplo de 32.
    [10000, 1000, 5120, 512],
  ])('%i×%i → %i×%i', (width, height, outWidth, outHeight) => {
    expect(modnetInputSize(width, height)).toEqual({
      width: outWidth,
      height: outHeight,
    });
  });
});

describe('toInputTensor', () => {
  it('writes RGB planes in order and maps 0..255 to -1..1', () => {
    const rgba = new Uint8ClampedArray([0, 128, 255, 255, 255, 0, 0, 255]);
    const tensor = toInputTensor(rgba, 2, 1);
    expect(tensor).toHaveLength(6);
    const expected = [
      // R
      -1,
      1,
      // G
      128 / 127.5 - 1,
      -1,
      // B
      1,
      -1,
    ];
    expected.forEach((value, i) => expect(tensor[i]).toBeCloseTo(value, 5));
  });

  it('rejects a buffer of the wrong size', () => {
    expect(() => toInputTensor(new Uint8ClampedArray(4), 2, 1)).toThrow(
      RangeError,
    );
  });
});

describe('toMask', () => {
  it('clamps to 0..1 and scales to 0..255', () => {
    const mask = toMask(new Float32Array([-0.1, 0.5, 1.2]), 3, 1);
    expect(mask.width).toBe(3);
    expect(mask.height).toBe(1);
    expect([...mask.alpha]).toEqual([0, 128, 255]);
  });

  it('rejects an output of the wrong size', () => {
    expect(() => toMask(new Float32Array(2), 3, 1)).toThrow(RangeError);
  });
});
