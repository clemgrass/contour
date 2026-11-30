import { describe, expect, it } from 'vitest';
import { unshuffle16 } from './shuffle';

describe('unshuffle16', () => {
  it('interleaves the low and high byte planes', () => {
    const shuffled = new Uint8Array([1, 2, 3, 10, 20, 30]);
    expect([...unshuffle16(shuffled)]).toEqual([1, 10, 2, 20, 3, 30]);
  });

  it('returns an empty array for empty input', () => {
    expect(unshuffle16(new Uint8Array(0))).toHaveLength(0);
  });

  it('rejects an odd length', () => {
    expect(() => unshuffle16(new Uint8Array(3))).toThrow(RangeError);
  });
});
