// El tiempo de este equipo: cuánto tardó "Quitando el fondo" en las últimas
// fotos de cada calidad (#52, docs/specs/2026-12-02-progreso-motor.md). Vale
// solo para la visita.

export const SAMPLES = 5;

// Suma una medida en segundos y deja las últimas `SAMPLES`.
export function addSample(
  samples: readonly number[],
  seconds: number,
): number[] {
  return [...samples, seconds].slice(-SAMPLES);
}

export function average(samples: readonly number[]): number | null {
  if (samples.length === 0) return null;
  return samples.reduce((sum, sample) => sum + sample, 0) / samples.length;
}
