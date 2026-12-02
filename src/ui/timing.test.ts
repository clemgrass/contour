import { describe, expect, it } from 'vitest';
import { addSample, average, SAMPLES } from './timing';

// Tiempo de este equipo: el promedio de las últimas 5 fotos (#52,
// docs/specs/2026-12-02-progreso-motor.md).
describe('addSample', () => {
  it('keeps the last five samples', () => {
    expect(SAMPLES).toBe(5);
    expect(addSample([1, 2, 3, 4, 5], 6)).toEqual([2, 3, 4, 5, 6]);
  });

  it('starts from no samples', () => {
    expect(addSample([], 2)).toEqual([2]);
  });
});

describe('average', () => {
  it('averages the samples', () => {
    expect(average([2, 4])).toBe(3);
  });

  it('has no average without samples', () => {
    expect(average([])).toBeNull();
  });
});
