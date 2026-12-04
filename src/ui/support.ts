// Qué le falta al navegador para ejecutar Contour (#78,
// docs/specs/2026-12-04-diagnostico.md). OPFS no cuenta: desde la ADR 0023 el
// motor trabaja en memoria si no lo hay.

export type Feature =
  'WebAssembly' | 'DecompressionStream' | 'OffscreenCanvas' | 'module worker';

// Lo justo de globalThis, para probarlo con un doble.
export interface SupportScope {
  WebAssembly?: unknown;
  DecompressionStream?: unknown;
  OffscreenCanvas?: unknown;
  Worker?: new (url: string, options?: WorkerOptions) => unknown;
}

const browser = globalThis as SupportScope;

export function missingFeatures(scope: SupportScope = browser): Feature[] {
  const missing: Feature[] = [];
  for (const feature of [
    'WebAssembly',
    'DecompressionStream',
    'OffscreenCanvas',
  ] as const) {
    if (scope[feature] === undefined) missing.push(feature);
  }
  if (!moduleWorkers(scope)) missing.push('module worker');
  return missing;
}

// Sin crear un worker: el navegador lee las opciones antes de analizar la URL.
// Si conoce `type`, llama al getter; después la URL inválida lanza SyntaxError
// sin pedir nada, así la CSP no ve nada. Uno sin workers de módulo ignora
// `type`.
export function moduleWorkers(scope: SupportScope = browser): boolean {
  const Worker = scope.Worker;
  if (Worker === undefined) return false;
  let read = false;
  const options = {
    get type(): WorkerType {
      read = true;
      return 'module';
    },
  };
  try {
    new Worker('http://[', options);
  } catch {
    // Se espera: la URL es inválida a propósito.
  }
  return read;
}
