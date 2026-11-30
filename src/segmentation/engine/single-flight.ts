// Una sola tarea en curso por clave, compartida por quienes la piden. Cada
// pedido tiene su id; si todos se van (`leave`), la tarea recibe `abort`.
// Una tarea abortada todavía puede estar terminando una parte que no se
// corta (armar el modelo, crear la sesión de ORT): el próximo pedido la
// espera antes de empezar otra, para no tener dos a la vez en memoria.

interface Flight<T> {
  promise: Promise<T>;
  ids: Set<number>;
  controller: AbortController;
}

export function createSingleFlight<K, T>() {
  const flights = new Map<K, Flight<T>>();
  const keys = new Map<number, K>();
  // La cola global: cada tarea nueva espera a la anterior, de cualquier
  // clave. Sin nada en curso, empieza de inmediato.
  let tail: Promise<unknown> = Promise.resolve();
  let active = 0;

  async function join(
    key: K,
    id: number,
    start: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    let flight = flights.get(key);
    while (flight?.controller.signal.aborted) {
      await flight.promise.catch(() => {});
      flight = flights.get(key);
    }
    if (!flight) {
      const controller = new AbortController();
      const created: Flight<T> = {
        // Un error síncrono de `start` también llega como rechazo.
        promise:
          active === 0
            ? new Promise<T>((resolve) => resolve(start(controller.signal)))
            : tail.then(() => start(controller.signal)),
        ids: new Set(),
        controller,
      };
      active++;
      tail = created.promise
        .catch(() => {})
        .finally(() => {
          active--;
          if (flights.get(key) === created) flights.delete(key);
        });
      flights.set(key, created);
      flight = created;
    }
    flight.ids.add(id);
    keys.set(id, key);
    try {
      return await flight.promise;
    } finally {
      flight.ids.delete(id);
      keys.delete(id);
    }
  }

  function leave(id: number): void {
    const key = keys.get(id);
    if (key === undefined) return;
    const flight = flights.get(key);
    keys.delete(id);
    if (!flight) return;
    flight.ids.delete(id);
    if (flight.ids.size === 0) flight.controller.abort();
  }

  // Los ids que esperan la tarea de esa clave, para mandarles el progreso.
  const ids = (key: K): number[] => [...(flights.get(key)?.ids ?? [])];

  return { join, leave, ids };
}
