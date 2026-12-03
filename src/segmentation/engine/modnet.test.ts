import { describe, expect, it } from 'vitest';
import {
  MODNET_MAX_PIXELS,
  modnetInputSize,
  toInputTensor,
  toMask,
} from './modnet';

describe('modnetInputSize', () => {
  it.each([
    [4000, 3000, 672, 512],
    [3000, 4000, 512, 672],
    [512, 512, 512, 512],
    [1920, 1080, 896, 512],
    // 2:1 queda justo en el tope (52c): no cambia.
    [2000, 1000, 1024, 512],
    // Más chica que 512: también se agranda, y también está en el tope.
    [100, 50, 1024, 512],
    // Más alargada que 2:1: se achica entera hasta el tope
    // (docs/specs/2026-12-03-tope-rapido.md). La primera que lo cruza:
    [2063, 1000, 992, 480],
    [6000, 2000, 1248, 416],
    [2000, 6000, 416, 1248],
    [10000, 1000, 2240, 224],
    [20000, 500, 3840, 96],
    // Más de 512:1: el lado menor queda en 32 y el mayor se limita.
    [160000, 300, 16384, 32],
  ])('%i×%i → %i×%i', (width, height, outWidth, outHeight) => {
    expect(modnetInputSize(width, height)).toEqual({
      width: outWidth,
      height: outHeight,
    });
  });

  it.each([
    [100, 10],
    [2001, 1000],
    [6000, 2000],
    [20000, 500],
    [160000, 300],
    [300, 160000],
    [4000, 3000],
  ])(
    '%i×%i never passes the cap, keeps multiples of 32 and the shape',
    (width, height) => {
      const size = modnetInputSize(width, height);
      expect(size.width * size.height).toBeLessThanOrEqual(MODNET_MAX_PIXELS);
      expect(size.width % 32).toBe(0);
      expect(size.height % 32).toBe(0);
      expect(size.width).toBeGreaterThanOrEqual(32);
      expect(size.height).toBeGreaterThanOrEqual(32);
      expect(size.width >= size.height).toBe(width >= height);
    },
  );

  // Menor de la revisión final: el modelo ve la foto con su forma, no
  // aplastada. Hasta 40:1, la proporción de la entrada difiere menos de 2 %.
  it.each([
    [2063, 1000],
    [3000, 1000],
    [6000, 2000],
    [4000, 400],
    [10000, 1000],
    [20000, 500],
    [500, 20000],
    [100, 10],
  ])('%i×%i keeps its shape within 2 %', (width, height) => {
    const size = modnetInputSize(width, height);
    const ratio = size.width / size.height / (width / height);
    expect(Math.max(ratio, 1 / ratio)).toBeLessThan(1.02);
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
