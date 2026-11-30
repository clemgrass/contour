import { describe, expect, it } from 'vitest';
import { readZip } from '../../test/zip-reader';
import { crc32 } from './crc32';
import { zipBlob } from './zip';

// Escritor de ZIP sin compresión (docs/specs/2026-11-30-guardar-todo.md).

const entry = (name: string, text: string) => {
  const data = new TextEncoder().encode(text);
  return { name, data: new Blob([data]), crc: crc32(data) };
};

async function read(blob: Blob) {
  return readZip(new Uint8Array(await blob.arrayBuffer()));
}

describe('zipBlob', () => {
  // 30 de noviembre de 2026, 14:05:38, hora local.
  const date = new Date(2026, 10, 30, 14, 5, 38);

  it('stores every entry with its name, size, CRC and data', async () => {
    const blob = zipBlob(
      [
        entry('planta-sin-fondo.png', 'uno'),
        entry('café-sin-fondo.png', 'dos dos'),
      ],
      date,
    );
    expect(blob.type).toBe('application/zip');
    const entries = await read(blob);
    expect(entries.map((e) => e.name)).toEqual([
      'planta-sin-fondo.png',
      'café-sin-fondo.png',
    ]);
    expect(entries.map((e) => new TextDecoder().decode(e.data))).toEqual([
      'uno',
      'dos dos',
    ]);
    for (const e of entries) {
      expect(e.method).toBe(0);
      expect(e.crc).toBe(crc32(e.data));
      expect(e.size).toBe(e.data.byteLength);
    }
  });

  it('marks names as UTF-8 and writes the DOS date', async () => {
    const [first] = await read(zipBlob([entry('ñandú.png', 'x')], date));
    expect((first?.flags ?? 0) & 0x0800).toBe(0x0800);
    expect(first?.date).toBe(((2026 - 1980) << 9) | (11 << 5) | 30);
    expect(first?.time).toBe((14 << 11) | (5 << 5) | 19);
  });

  it('declares Unix with read and write permissions', async () => {
    const bytes = new Uint8Array(
      await zipBlob([entry('a.png', 'x')], date).arrayBuffer(),
    );
    const view = new DataView(bytes.buffer);
    const central = view.getUint32(bytes.length - 22 + 16, true);
    expect(view.getUint16(central + 4, true) >> 8).toBe(3);
    expect(view.getUint32(central + 38, true) >>> 16).toBe(0o100644);
  });

  it('refuses an empty ZIP', () => {
    expect(() => zipBlob([], date)).toThrow(/vacío/);
  });
});
