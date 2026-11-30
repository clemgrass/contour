import type { Lang } from './i18n';

// Las tres calidades (ADR 0014) y la que viene elegida según el equipo
// (spec de la app, "Calidad").

export type Quality = 'fast' | 'normal' | 'detail';

export const QUALITIES: readonly Quality[] = ['fast', 'normal', 'detail'];

// Segundos por foto medidos en el notebook de referencia (ADR 0015). Después
// de la primera foto, la app mostrará el promedio de este equipo (#27).
export const SECONDS: Record<Quality, number> = {
  fast: 1,
  normal: 4,
  detail: 22,
};

// Con 4 GB o menos, o sin el dato y con pantalla táctil (como un iPhone):
// Rápido. Si no, Normal. Se revisa al probar Normal en un celular real.
export function defaultQuality(env: {
  deviceMemory?: number;
  coarsePointer: boolean;
}): Quality {
  if (env.deviceMemory !== undefined) {
    return env.deviceMemory <= 4 ? 'fast' : 'normal';
  }
  return env.coarsePointer ? 'fast' : 'normal';
}

// Con palabras y no con "≈", que Figtree no trae (decisión del usuario,
// 2026-11-29). "unos 1 s" no es correcto en español.
export function aboutSeconds(seconds: number, lang: Lang): string {
  if (lang === 'en') return `about ${seconds} s`;
  return seconds === 1 ? '1 s aprox.' : `unos ${seconds} s`;
}
