import { describe, expect, it } from 'vitest';
import { resultFileName } from './result-name';

// Spec de la app, "Salida" > "Nombre del archivo".
describe('resultFileName', () => {
  it('replaces the extension with the suffix of each language', () => {
    expect(resultFileName('foto.jpg', 'es')).toBe('foto-sin-fondo.png');
    expect(resultFileName('foto.jpg', 'en')).toBe('foto-no-background.png');
  });

  it('removes only the last extension', () => {
    expect(resultFileName('a.b.png', 'es')).toBe('a.b-sin-fondo.png');
  });

  it('keeps a name without an extension', () => {
    expect(resultFileName('foto', 'es')).toBe('foto-sin-fondo.png');
  });

  it('keeps a name that starts with a dot', () => {
    expect(resultFileName('.png', 'es')).toBe('.png-sin-fondo.png');
  });
});
