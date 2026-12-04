import { describe, expect, it, vi } from 'vitest';
import { BATCH_LOCK } from './batch-lock';
import {
  batchBusy,
  eraseStored,
  formatStored,
  readStored,
  type EraseDeps,
} from './erase';

// "Guardado en este navegador" y "Borrar" (#76,
// docs/specs/2026-12-04-boton-borrar.md).

function fakeDeps(over: Partial<EraseDeps> = {}) {
  const steps: string[] = [];
  const deps: EraseDeps = {
    locks: null,
    usage: () => Promise.resolve(76_600_000),
    hasModels: () => Promise.resolve(false),
    hasOffline: () => Promise.resolve(false),
    saveAnswer: () => null,
    clearModels: vi.fn(() => {
      steps.push('models');
      return Promise.resolve();
    }),
    forgetOffline: vi.fn(() => {
      steps.push('offline');
      return Promise.resolve();
    }),
    forgetAnswer: vi.fn(() => void steps.push('answer')),
    ...over,
  };
  return { deps, steps };
}

// Un LockManager que concede o no, según `free`, y anota cada pedido.
function locks(free: boolean, held: string[] = []) {
  const requests: [string, LockOptions][] = [];
  return {
    requests,
    request<T>(
      name: string,
      options: LockOptions,
      callback: (lock: Lock | null) => T | Promise<T>,
    ): Promise<T> {
      requests.push([name, options]);
      return Promise.resolve(callback(free ? ({} as Lock) : null));
    },
    query: () =>
      Promise.resolve({
        held: held.map((name) => ({ name, mode: 'shared' as const })),
        pending: [],
      }),
  };
}

describe('formatStored', () => {
  it.each([
    [76_600_000, 'es', '77 MB'],
    [1_000_000, 'en', '1 MB'],
    [400_000, 'es', 'menos de 1 MB'],
    [0, 'en', 'less than 1 MB'],
  ] as const)('%s bytes in %s → %s', (bytes, lang, text) => {
    expect(formatStored(bytes, lang)).toBe(text);
  });
});

describe('readStored', () => {
  it('is empty with nothing stored, whatever the usage says', async () => {
    expect(await readStored(fakeDeps().deps)).toEqual({
      stored: false,
      bytes: 76_600_000,
    });
  });

  it.each([
    ['the model', { hasModels: () => Promise.resolve(true) }],
    ['the offline copy', { hasOffline: () => Promise.resolve(true) }],
    ['the answer', { saveAnswer: () => 'yes' }],
  ] as const)('counts %s alone', async (_, over) => {
    expect((await readStored(fakeDeps(over).deps)).stored).toBe(true);
  });

  it('reads 0 bytes when the browser cannot estimate', async () => {
    const { deps } = fakeDeps({
      usage: () => Promise.reject(new Error('sin estimate')),
      saveAnswer: () => 'yes',
    });
    expect(await readStored(deps)).toEqual({ stored: true, bytes: 0 });
  });
});

describe('batchBusy', () => {
  it('is true only while another tab holds the batch lock', async () => {
    expect(await batchBusy(locks(true, [BATCH_LOCK]))).toBe(true);
    expect(await batchBusy(locks(true, ['otro']))).toBe(false);
    expect(await batchBusy(null)).toBe(false);
  });
});

describe('eraseStored', () => {
  it('erases the answer, the model and the offline copy inside the lock', async () => {
    const free = locks(true);
    const { deps, steps } = fakeDeps({ locks: free });
    expect(await eraseStored(deps)).toBe('done');
    expect(steps).toEqual(['answer', 'models', 'offline']);
    expect(free.requests).toEqual([
      [BATCH_LOCK, { mode: 'exclusive', ifAvailable: true }],
    ]);
  });

  it('touches nothing while a batch holds the lock', async () => {
    const { deps, steps } = fakeDeps({ locks: locks(false) });
    expect(await eraseStored(deps)).toBe('busy');
    expect(steps).toEqual([]);
  });

  // Lo que se pueda borrar se borra igual (revisión del #76).
  it('fails when the model cannot be cleared, but forgets the rest', async () => {
    const { deps, steps } = fakeDeps({
      clearModels: () =>
        Promise.reject(new DOMException('No', 'NoModificationAllowedError')),
    });
    expect(await eraseStored(deps)).toBe('failed');
    expect(steps).toEqual(['answer', 'offline']);
  });

  it('erases without the lock when the browser refuses it', async () => {
    const { deps, steps } = fakeDeps({
      locks: {
        request: () =>
          Promise.reject(new DOMException('Denegado', 'SecurityError')),
        query: () => Promise.resolve({ held: [], pending: [] }),
      },
    });
    expect(await eraseStored(deps)).toBe('done');
    expect(steps).toEqual(['answer', 'models', 'offline']);
  });

  it('erases without Web Locks', async () => {
    const { deps, steps } = fakeDeps();
    expect(await eraseStored(deps)).toBe('done');
    expect(steps).toEqual(['answer', 'models', 'offline']);
  });
});
