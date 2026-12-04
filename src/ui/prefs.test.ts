import { describe, expect, it } from 'vitest';
import { readPref, removePref, writePref } from './prefs';

// Un Storage mínimo y propio (ADR 0009: fakes de tipos propios).
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

// Como el localStorage de una ventana privada o con el almacenamiento
// bloqueado: cualquier acceso lanza.
function blockedStorage(): Storage {
  const fail = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  return {
    ...memoryStorage(),
    getItem: fail,
    setItem: fail,
    removeItem: fail,
  };
}

describe('prefs', () => {
  // "Borrar" quita la respuesta a "Guardar" (#76).
  it('removes a value and keeps the others', () => {
    const storage = memoryStorage();
    writePref('contour:save-model', 'yes', storage);
    writePref('contour:theme', 'dark', storage);
    removePref('contour:save-model', storage);
    expect(readPref('contour:save-model', storage)).toBeNull();
    expect(readPref('contour:theme', storage)).toBe('dark');
  });

  it('does not throw when removing fails', () => {
    expect(() =>
      removePref('contour:save-model', blockedStorage()),
    ).not.toThrow();
  });

  it('round-trips a value', () => {
    const storage = memoryStorage();
    writePref('contour:theme', 'dark', storage);
    expect(readPref('contour:theme', storage)).toBe('dark');
  });

  it('returns null for a key never written', () => {
    expect(readPref('contour:lang', memoryStorage())).toBeNull();
  });

  it('returns null when storage throws', () => {
    expect(readPref('contour:theme', blockedStorage())).toBeNull();
  });

  it('does not throw when writing fails', () => {
    expect(() =>
      writePref('contour:theme', 'dark', blockedStorage()),
    ).not.toThrow();
  });

  it('works without any storage', () => {
    expect(readPref('contour:theme', null)).toBeNull();
    expect(() => writePref('contour:theme', 'dark', null)).not.toThrow();
  });
});
