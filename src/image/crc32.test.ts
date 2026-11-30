import { describe, expect, it } from 'vitest';
import { crc32 } from './crc32';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(bytes('123456789'))).toBe(0xcbf43926);
  });

  it('gives 0 for no bytes', () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('gives the same value in parts as in one go', () => {
    const whole = bytes('Quita el fondo de tus fotos.');
    const first = crc32(whole.subarray(0, 10));
    expect(crc32(whole.subarray(10), first)).toBe(crc32(whole));
  });
});
