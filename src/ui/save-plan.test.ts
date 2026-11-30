import { describe, expect, it } from 'vitest';
import {
  planShare,
  planZip,
  uniqueNames,
  zipName,
  type SaveItem,
} from './save-plan';

// Pasos y nombres de "Guardar todo" (docs/specs/2026-11-30-guardar-todo.md).

const MiB = 2 ** 20;
const items = (...sizes: number[]): SaveItem[] =>
  sizes.map((size, index) => ({
    id: index + 1,
    name: `${index + 1}.png`,
    size,
  }));

describe('planShare', () => {
  it('groups up to 10 files', () => {
    const steps = planShare(items(...Array<number>(12).fill(MiB)));
    expect(steps).toEqual([
      { kind: 'share', ids: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
      { kind: 'share', ids: [11, 12] },
    ]);
  });

  it('keeps each group under 50 MiB', () => {
    expect(planShare(items(20 * MiB, 20 * MiB, 20 * MiB))).toEqual([
      { kind: 'share', ids: [1, 2] },
      { kind: 'share', ids: [3] },
    ]);
  });

  it('downloads a photo of 50 MiB or more on its own, in order', () => {
    expect(planShare(items(MiB, 60 * MiB, MiB, 50 * MiB))).toEqual([
      { kind: 'share', ids: [1] },
      { kind: 'download', id: 2 },
      { kind: 'share', ids: [3] },
      { kind: 'download', id: 4 },
    ]);
  });

  it('gives no steps without photos', () => {
    expect(planShare([])).toEqual([]);
  });
});

describe('planZip', () => {
  it('makes one ZIP when everything fits', () => {
    expect(planZip(items(MiB, MiB, MiB))).toEqual([
      { kind: 'zip', ids: [1, 2, 3] },
    ]);
  });

  it('splits before passing the limit, counting the headers', () => {
    // Cada foto mide 400 bytes y sus cabeceras 76 + 2 × 5 (nombre) = 86.
    // Con el fin del directorio (22), caben dos por ZIP de 1000 bytes.
    expect(planZip(items(400, 400, 400), 1000)).toEqual([
      { kind: 'zip', ids: [1, 2] },
      { kind: 'zip', ids: [3] },
    ]);
  });

  it('refuses a photo that does not fit in any ZIP', () => {
    expect(() => planZip(items(2000), 1000)).toThrow(/no cabe/);
  });
});

describe('uniqueNames', () => {
  it('numbers repeated names before the extension', () => {
    expect(uniqueNames(['a.png', 'b.png', 'a.png', 'a.png'])).toEqual([
      'a.png',
      'b.png',
      'a (2).png',
      'a (3).png',
    ]);
  });

  it('treats names that differ only in case as repeated', () => {
    // Windows y macOS no distinguen mayúsculas al extraer.
    expect(uniqueNames(['Foto.png', 'foto.png'])).toEqual([
      'Foto.png',
      'foto (2).png',
    ]);
  });

  it('skips a number that is already taken', () => {
    expect(uniqueNames(['a (2).png', 'a.png', 'a.png'])).toEqual([
      'a (2).png',
      'a.png',
      'a (3).png',
    ]);
  });

  it('adds .png to a repeated name without it', () => {
    expect(uniqueNames(['foto', 'foto'])).toEqual(['foto', 'foto (2).png']);
  });

  it('gives no names for no names', () => {
    expect(uniqueNames([])).toEqual([]);
  });
});

describe('zipName', () => {
  it('uses the local date', () => {
    expect(zipName(new Date(2026, 0, 5, 23, 59))).toBe(
      'contour-2026-01-05.zip',
    );
  });
});
