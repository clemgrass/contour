import { describe, expect, it } from 'vitest';
import { BATCH_LOCK, createBatchLock, type BatchLocks } from './batch-lock';

// El bloqueo que avisa a la página de privacidad que hay un lote en curso
// (#76, docs/specs/2026-12-04-boton-borrar.md, "Otras pestañas").

// Un LockManager falso: concede a mano y cuenta lo que sigue tomado.
function fakeLocks() {
  const requests: { name: string; mode: string; grant: () => void }[] = [];
  let held = 0;
  const locks: BatchLocks = {
    request(name, options, callback) {
      return new Promise((resolve) => {
        requests.push({
          name,
          mode: options.mode ?? 'exclusive',
          grant: () => {
            held++;
            void Promise.resolve(
              callback({ name, mode: options.mode } as Lock),
            ).then((value) => {
              held--;
              resolve(value);
            });
          },
        });
      });
    },
  };
  return { locks, requests, held: () => held };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createBatchLock', () => {
  it('asks once for the shared batch lock and waits until granted', async () => {
    const { locks, requests, held } = fakeLocks();
    const lock = createBatchLock(locks);
    let granted = false;
    const first = lock.acquire().then(() => (granted = true));
    void lock.acquire();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ name: BATCH_LOCK, mode: 'shared' });
    await flush();
    expect(granted).toBe(false);
    requests[0]!.grant();
    await first;
    expect(held()).toBe(1);
  });

  it('lets go on release, and asks again for the next batch', async () => {
    const { locks, requests, held } = fakeLocks();
    const lock = createBatchLock(locks);
    const acquired = lock.acquire();
    requests[0]!.grant();
    await acquired;
    lock.release();
    await flush();
    expect(held()).toBe(0);
    void lock.acquire();
    expect(requests).toHaveLength(2);
  });

  it('lets go right away when released before it was granted', async () => {
    const { locks, requests, held } = fakeLocks();
    const lock = createBatchLock(locks);
    void lock.acquire();
    lock.release();
    requests[0]!.grant();
    await flush();
    expect(held()).toBe(0);
  });

  // Chrome con los datos del sitio bloqueados rechaza la Locks API: el lote
  // sigue, sin bloqueo (revisión del #76).
  it('works when the browser refuses the lock', async () => {
    const lock = createBatchLock({
      request: () =>
        Promise.reject(new DOMException('Denegado', 'SecurityError')),
    });
    await expect(lock.acquire()).resolves.toBeUndefined();
  });

  it('works without Web Locks', async () => {
    const lock = createBatchLock(null);
    await expect(lock.acquire()).resolves.toBeUndefined();
    expect(() => lock.release()).not.toThrow();
  });
});
