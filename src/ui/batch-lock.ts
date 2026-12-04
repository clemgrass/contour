// El bloqueo del navegador que dice "esta pestaña tiene un lote en curso"
// (#76, docs/specs/2026-12-04-boton-borrar.md, "Otras pestañas"). La pestaña
// del inicio lo toma compartido mientras procesa; la página de privacidad lo
// pide exclusivo para borrar. Web Locks vale para todas las pestañas del
// mismo origen.

export const BATCH_LOCK = 'contour-batch';

// La única forma de `navigator.locks.request` que usa Contour.
export interface BatchLocks {
  request<T>(
    name: string,
    options: LockOptions,
    callback: (lock: Lock | null) => T | Promise<T>,
  ): Promise<T>;
}

function browserLocks(): BatchLocks | null {
  try {
    return globalThis.navigator?.locks ?? null;
  } catch {
    return null;
  }
}

export interface BatchLock {
  // Resuelve cuando el bloqueo está concedido. Llamarla de nuevo no pide
  // otro.
  acquire(): Promise<void>;
  // Lo suelta, aunque todavía no se haya concedido.
  release(): void;
}

// Sin Web Locks (navegador antiguo), no bloquea nada.
export function createBatchLock(
  locks: BatchLocks | null = browserLocks(),
): BatchLock {
  let granted: Promise<void> | null = null;
  let letGo: (() => void) | null = null;
  return {
    acquire() {
      if (!locks) return Promise.resolve();
      if (granted) return granted;
      const held = new Promise<void>((resolve) => (letGo = resolve));
      granted = new Promise<void>((resolve) => {
        locks
          .request(BATCH_LOCK, { mode: 'shared' }, () => {
            resolve();
            return held;
          })
          // Si el navegador niega la Locks API (datos del sitio bloqueados),
          // el lote sigue sin bloqueo, como sin Web Locks.
          .catch(() => resolve());
      });
      return granted;
    },
    release() {
      letGo?.();
      letGo = null;
      granted = null;
    },
  };
}
