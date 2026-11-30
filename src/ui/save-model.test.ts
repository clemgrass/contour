import { describe, expect, it } from 'vitest';
import { readSaveModel, writeSaveModel } from './save-model';

// La respuesta a "¿Guardar la calidad?" se recuerda en el navegador (ADR
// 0023), como el tema y el idioma.

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
    clear: () => data.clear(),
    key: () => null,
    get length() {
      return data.size;
    },
  };
}

// Como el localStorage de Safari en una ventana privada.
const throwing = {
  getItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
} as unknown as Storage;

describe('save model answer', () => {
  it('remembers yes and no', () => {
    const storage = memoryStorage();
    expect(readSaveModel(storage)).toBeNull();
    writeSaveModel(true, storage);
    expect(readSaveModel(storage)).toBe(true);
    writeSaveModel(false, storage);
    expect(readSaveModel(storage)).toBe(false);
    expect(storage.getItem('contour:save-model')).toBe('no');
  });

  it('ignores an unknown value', () => {
    const storage = memoryStorage();
    storage.setItem('contour:save-model', 'quizás');
    expect(readSaveModel(storage)).toBeNull();
  });

  it('works for this visit when storage throws', () => {
    expect(readSaveModel(throwing)).toBeNull();
    expect(() => writeSaveModel(true, throwing)).not.toThrow();
  });
});
