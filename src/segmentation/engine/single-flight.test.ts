import { describe, expect, it } from 'vitest';
import { createSingleFlight } from './single-flight';

// Un solo `prepare` por calidad dentro del worker (revisión final del #50):
// así cancelar y volver a empezar nunca arma dos sesiones a la vez.

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

describe('createSingleFlight', () => {
  it('shares one run between callers of the same key', async () => {
    const flights = createSingleFlight<string, string>();
    let runs = 0;
    const gate = deferred<string>();
    const start = () => {
      runs++;
      return gate.promise;
    };
    const a = flights.join('fast', 1, start);
    const b = flights.join('fast', 2, start);
    expect(flights.ids('fast')).toEqual([1, 2]);
    gate.resolve('lista');
    expect(await Promise.all([a, b])).toEqual(['lista', 'lista']);
    expect(runs).toBe(1);
  });

  it('aborts the run only when every caller left', () => {
    const flights = createSingleFlight<string, string>();
    let signal: AbortSignal | undefined;
    const gate = deferred<string>();
    void flights.join('fast', 1, (s) => ((signal = s), gate.promise));
    void flights.join('fast', 2, () => gate.promise);
    flights.leave(1);
    expect(signal?.aborted).toBe(false);
    flights.leave(2);
    expect(signal?.aborted).toBe(true);
    gate.resolve('abortada');
  });

  it('waits for an aborted run to finish before starting another', async () => {
    const flights = createSingleFlight<string, string>();
    const first = deferred<string>();
    const order: string[] = [];
    void flights.join('fast', 1, () => {
      order.push('empieza 1');
      return first.promise.then((value) => (order.push('termina 1'), value));
    });
    flights.leave(1);
    const second = flights.join('fast', 2, () => {
      order.push('empieza 2');
      return Promise.resolve('lista');
    });
    await Promise.resolve();
    expect(order).toEqual(['empieza 1']);
    first.resolve('abortada');
    expect(await second).toBe('lista');
    expect(order).toEqual(['empieza 1', 'termina 1', 'empieza 2']);
  });

  it('ignores leaving an unknown id', () => {
    const flights = createSingleFlight<string, string>();
    expect(() => flights.leave(99)).not.toThrow();
    expect(flights.ids('fast')).toEqual([]);
  });

  // Revisión final del #51: tampoco dos armados de calidades distintas a la
  // vez. Una sola sesión grande en memoria (ADR 0014).
  it('runs one key after another', async () => {
    const flights = createSingleFlight<string, string>();
    const first = deferred<string>();
    const order: string[] = [];
    void flights.join('normal', 1, () => {
      order.push('empieza normal');
      return first.promise.then(
        (value) => (order.push('termina normal'), value),
      );
    });
    const second = flights.join('fast', 2, () => {
      order.push('empieza fast');
      return Promise.resolve('lista');
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(order).toEqual(['empieza normal']);
    first.resolve('lista');
    expect(await second).toBe('lista');
    expect(order).toEqual(['empieza normal', 'termina normal', 'empieza fast']);
  });
});
