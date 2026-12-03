import { describe, expect, it } from 'vitest';
import { aboutSeconds, defaultQuality, SECONDS } from './quality';

// Regla de la spec de la app, "Calidad" > "Opción por defecto".
describe('defaultQuality', () => {
  it('picks fast with 4 GB or less', () => {
    expect(defaultQuality({ deviceMemory: 4, coarsePointer: false })).toBe(
      'fast',
    );
    expect(defaultQuality({ deviceMemory: 2, coarsePointer: false })).toBe(
      'fast',
    );
  });

  it('picks normal with 8 GB', () => {
    expect(defaultQuality({ deviceMemory: 8, coarsePointer: false })).toBe(
      'normal',
    );
  });

  it('picks fast without deviceMemory on a touch screen', () => {
    expect(defaultQuality({ coarsePointer: true })).toBe('fast');
  });

  it('picks normal without deviceMemory with a mouse', () => {
    expect(defaultQuality({ coarsePointer: false })).toBe('normal');
  });

  it('uses deviceMemory over the pointer', () => {
    expect(defaultQuality({ deviceMemory: 8, coarsePointer: true })).toBe(
      'normal',
    );
  });
});

describe('aboutSeconds', () => {
  it('writes the times in Spanish', () => {
    expect(aboutSeconds(1, 'es')).toBe('1 s aprox.');
    expect(aboutSeconds(4, 'es')).toBe('unos 4 s');
    expect(aboutSeconds(22, 'es')).toBe('unos 22 s');
  });

  it('writes the times in English', () => {
    expect(aboutSeconds(1, 'en')).toBe('about 1 s');
    expect(aboutSeconds(22, 'en')).toBe('about 22 s');
  });

  it('keeps the times measured on the reference notebook', () => {
    expect(SECONDS).toEqual({ fast: 1, normal: 4, detail: 22 });
  });
});

// Hasta el #51, producción solo tiene Rápido (decisión del usuario,
// 2026-11-30): la recomendada nunca es una calidad que no está.
describe('defaultQuality with the available qualities', () => {
  it('falls back to the first available quality', () => {
    expect(defaultQuality({ coarsePointer: false }, ['fast'])).toBe('fast');
    expect(
      defaultQuality({ deviceMemory: 8, coarsePointer: false }, ['fast']),
    ).toBe('fast');
  });

  it('keeps the rule when every quality is available', () => {
    expect(defaultQuality({ coarsePointer: false })).toBe('normal');
    expect(
      defaultQuality({ coarsePointer: false }, ['fast', 'normal', 'detail']),
    ).toBe('normal');
  });
});

// Con el tiempo medido en este equipo (#52).
describe('aboutSeconds here', () => {
  it('rounds and says here in Spanish', () => {
    expect(aboutSeconds(6.4, 'es', true)).toBe('unos 6 s aquí');
    expect(aboutSeconds(0.6, 'es', true)).toBe('1 s aprox. aquí');
  });

  it('rounds and says here in English', () => {
    expect(aboutSeconds(6.4, 'en', true)).toBe('about 6 s here');
    expect(aboutSeconds(1.2, 'en', true)).toBe('about 1 s here');
  });
});
