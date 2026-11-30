import { describe, expect, it } from 'vitest';
import { EMPTY_SHARE, isEmptyMask } from './coverage';

// Máscara vacía (ADR 0024): menos del 0,2 % de los píxeles con alfa ≥ 128.

function mask(opaque: number, value = 255) {
  const alpha = new Uint8ClampedArray(10_000);
  alpha.fill(value, 0, opaque);
  return { width: 100, height: 100, alpha };
}

describe('isEmptyMask', () => {
  it('uses 0.2 %', () => {
    expect(EMPTY_SHARE).toBe(0.002);
  });

  it('is empty below 0.2 %', () => {
    expect(isEmptyMask(mask(19))).toBe(true);
  });

  it('is not empty from 0.2 % on', () => {
    expect(isEmptyMask(mask(21))).toBe(false);
  });

  it('does not count pixels below 128', () => {
    expect(isEmptyMask(mask(5_000, 127))).toBe(true);
  });
});
