import { describe, expect, it } from 'vitest';
import { missingFeatures, moduleWorkers, type SupportScope } from './support';

// Un Worker que lee `type` como lo hace un navegador con workers de módulo,
// y lanza al ver la URL inválida, sin pedir nada.
class ModuleWorker {
  constructor(...args: [string, WorkerOptions?]) {
    void args[1]?.type;
    throw new SyntaxError('invalid URL');
  }
}
// Uno viejo: ignora `type`.
class ClassicWorker {
  constructor() {
    throw new SyntaxError('invalid URL');
  }
}

function scope(over: Partial<SupportScope> = {}): SupportScope {
  return {
    WebAssembly: {},
    DecompressionStream: class {},
    OffscreenCanvas: class {},
    Worker: ModuleWorker,
    ...over,
  };
}

describe('missingFeatures', () => {
  it('finds nothing missing in a capable browser', () => {
    expect(missingFeatures(scope())).toEqual([]);
  });

  for (const feature of [
    'WebAssembly',
    'DecompressionStream',
    'OffscreenCanvas',
  ] as const) {
    it(`names ${feature} when it is missing`, () => {
      expect(missingFeatures(scope({ [feature]: undefined }))).toEqual([
        feature,
      ]);
    });
  }

  it('names module workers without Worker', () => {
    expect(missingFeatures(scope({ Worker: undefined }))).toEqual([
      'module worker',
    ]);
  });

  it('names module workers when Worker ignores the type', () => {
    expect(missingFeatures(scope({ Worker: ClassicWorker }))).toEqual([
      'module worker',
    ]);
  });

  it('does not ask for OPFS', () => {
    // El scope no trae navigator.storage: igual es compatible (ADR 0023).
    expect(missingFeatures(scope())).toEqual([]);
  });
});

describe('moduleWorkers', () => {
  it('is false without Worker', () => {
    expect(moduleWorkers({})).toBe(false);
  });

  it('is true when Worker reads the type', () => {
    expect(moduleWorkers({ Worker: ModuleWorker })).toBe(true);
  });

  // Pasar la URL a Worker es un punto de control de Trusted Types: la CSP
  // lo reporta aunque la URL sea inválida. Leer `type` tiene que cortar ahí.
  it('stops at the options, before the URL reaches Worker', () => {
    let reachedUrl = false;
    class CheckedWorker {
      constructor(...args: [string, WorkerOptions?]) {
        void args[1]?.type;
        reachedUrl = true;
        throw new SyntaxError('invalid URL');
      }
    }
    expect(moduleWorkers({ Worker: CheckedWorker })).toBe(true);
    expect(reachedUrl).toBe(false);
  });
});
