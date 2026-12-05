import { describe, expect, it } from 'vitest';
import {
  breakdown,
  worstInteraction,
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
