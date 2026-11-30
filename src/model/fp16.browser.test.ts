import { expect, it } from 'vitest';
import { fp16ToFp32, fp16ToFp32Js } from './fp16';

// En Chromium hay `Float16Array`: la conversión en JS tiene que dar lo mismo
// en los 65.536 valores de fp16.
it('matches Float16Array on every fp16 value', () => {
  const bits = new Uint16Array(65536).map((_, i) => i);
  const bytes = new Uint8Array(bits.buffer);
  const js = fp16ToFp32Js(bytes);
  const native = fp16ToFp32(bytes);
  const mismatches: number[] = [];
  for (let i = 0; i < 65536; i++) {
    const same =
      Object.is(js[i], native[i]) ||
      (Number.isNaN(js[i]) && Number.isNaN(native[i]));
    if (!same) mismatches.push(i);
  }
  expect(mismatches).toEqual([]);
  expect('Float16Array' in globalThis).toBe(true);
});
