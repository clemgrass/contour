import { describe, expect, it } from 'vitest';
import { fp16ToFp32Js } from './fp16';

// Los pesos viajan en fp16 y ORT los necesita en fp32 (ADR 0016). La
// conversión en JS es el respaldo de `Float16Array` y conserva los
// subnormales (nota del #49 en el #51).

const half = (...values: number[]) => {
  const bytes = new Uint8Array(values.length * 2);
  values.forEach((value, i) => {
    bytes[2 * i] = value & 0xff;
    bytes[2 * i + 1] = value >> 8;
  });
  return bytes;
};

describe('fp16ToFp32Js', () => {
  it.each([
    [0x3c00, 1],
    [0x0001, 5.960464477539063e-8],
    [0x7c00, Infinity],
    [0xfc00, -Infinity],
    [0x7bff, 65504],
    [0xc000, -2],
    [0x0000, 0],
  ])('0x%s → %s', (bits, expected) => {
    expect(fp16ToFp32Js(half(bits))[0]).toBe(expected);
  });

  it('keeps the sign of zero', () => {
    expect(Object.is(fp16ToFp32Js(half(0x8000))[0], -0)).toBe(true);
  });

  it('maps NaN to NaN', () => {
    expect(fp16ToFp32Js(half(0x7e00))[0]).toBeNaN();
  });

  it('rejects an odd length', () => {
    expect(() => fp16ToFp32Js(new Uint8Array(3))).toThrow(RangeError);
  });
});
