import { describe, expect, it } from 'vitest';
import {
  breakdown,
  mainThreadLatency,
  worstInteraction,
  worstMainThread,
  type EventSample,
} from './e2e/timing/inp.ts';

function sample(over: Partial<EventSample>): EventSample {
  return {
    name: 'click',
    duration: 100,
    interactionId: 1,
    startTime: 1000,
    processingStart: 1010,
    processingEnd: 1030,
    target: 'BUTTON:Guardar',
    ...over,
  };
}

describe('worstInteraction', () => {
  // El INP solo cuenta interacciones: pasar el puntero no lo es (#78, push).
  it('ignores events that are not part of an interaction', () => {
    const hover = sample({
      name: 'pointerover',
      duration: 264,
      interactionId: 0,
    });
    const click = sample({ duration: 120 });
    expect(worstInteraction([hover, click])).toBe(click);
  });

  it('is null without interactions', () => {
    expect(worstInteraction([])).toBeNull();
    expect(
      worstInteraction([sample({ name: 'pointerout', interactionId: 0 })]),
    ).toBeNull();
  });

  it('takes the longest interaction', () => {
    const slow = sample({ duration: 180, interactionId: 2 });
    expect(worstInteraction([sample({}), slow, sample({ duration: 40 })])).toBe(
      slow,
    );
  });
});

describe('breakdown', () => {
  it('splits the time into wait, run and paint', () => {
    expect(breakdown(sample({}))).toBe(
      'click 100 ms en BUTTON:Guardar: espera 10, proceso 20, presentación 70',
    );
  });
});

// La medida del hilo principal (#69): del toque al fin del trabajo del hilo
// principal en su cuadro. Sin el raster ni la composición.
describe('mainThreadLatency', () => {
  // startTime 1000, processingEnd 1030.
  it('ends at processingEnd without a long animation frame', () => {
    expect(mainThreadLatency(sample({}), [])).toBe(30);
  });

  it('ends where the long animation frame ends', () => {
    expect(
      mainThreadLatency(sample({}), [{ startTime: 1020, duration: 80 }]),
    ).toBe(100);
  });

  it('measures from the event, not from a frame that began earlier', () => {
    expect(
      mainThreadLatency(sample({}), [{ startTime: 900, duration: 200 }]),
    ).toBe(100);
  });

  it('counts processingEnd on the frame edge as inside', () => {
    expect(
      mainThreadLatency(sample({}), [{ startTime: 1000, duration: 30 }]),
    ).toBe(30);
  });

  it('uses the frame that holds processingEnd when two overlap the event', () => {
    expect(
      mainThreadLatency(sample({}), [
        { startTime: 980, duration: 30 },
        { startTime: 1010, duration: 80 },
      ]),
    ).toBe(90);
  });

  it('ignores a frame that does not hold processingEnd', () => {
    expect(
      mainThreadLatency(sample({}), [
        { startTime: 2000, duration: 300 },
        { startTime: 700, duration: 100 },
      ]),
    ).toBe(30);
  });
});

describe('worstMainThread', () => {
  it('ignores events that are not part of an interaction', () => {
    const hover = sample({ name: 'pointerover', interactionId: 0 });
    expect(
      worstMainThread([hover], [{ startTime: 1020, duration: 500 }]),
    ).toBeNull();
  });

  it('picks the highest latency, not the longest duration', () => {
    const long = sample({ duration: 400, interactionId: 1 });
    const busy = sample({
      duration: 150,
      interactionId: 2,
      startTime: 5000,
      processingStart: 5005,
      processingEnd: 5010,
    });
    const worst = worstMainThread(
      [long, busy],
      [{ startTime: 5000, duration: 260 }],
    );
    expect(worst).toEqual({ sample: busy, latency: 260 });
  });

  it('takes the slowest event of an interaction with several events', () => {
    const down = sample({ name: 'pointerdown', interactionId: 7 });
    const click = sample({
      name: 'click',
      interactionId: 7,
      startTime: 1040,
      processingStart: 1045,
      processingEnd: 1050,
    });
    const worst = worstMainThread(
      [down, click],
      [{ startTime: 1045, duration: 200 }],
    );
    expect(worst).toEqual({ sample: click, latency: 205 });
  });

  it('is null without interactions', () => {
    expect(worstMainThread([], [])).toBeNull();
  });
});
