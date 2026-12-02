import { QUALITIES, type Quality } from '../segmentation';
import type { Lang } from './i18n';

// Las tres calidades (ADR 0014) y la que viene elegida según el equipo
// (spec de la app, "Calidad").

export { QUALITIES, type Quality } from '../segmentation';

// Segundos por foto medidos en el notebook de referencia (ADR 0015). Después
// de la primera foto, la app mostrará el promedio de este equipo (#27).
export const SECONDS: Record<Quality, number> = {
  fast: 1,
  normal: 4,
  detail: 22,
};

// Con 4 GB o menos, o sin el dato y con pantalla táctil (como un iPhone):
// Rápido. Si no, Normal. Se revisa al probar Normal en un celular real.
// Si la elegida no está disponible, la primera que sí.
export function defaultQuality(
  env: { deviceMemory?: number; coarsePointer: boolean },
  available: readonly Quality[] = QUALITIES,
): Quality {
  const byDevice =
    env.deviceMemory !== undefined
      ? env.deviceMemory <= 4
        ? 'fast'
        : 'normal'
      : env.coarsePointer
        ? 'fast'
        : 'normal';
  return available.includes(byDevice) ? byDevice : (available[0] ?? 'fast');
}

// Con palabras y no con "≈", que Figtree no trae (decisión del usuario,
// 2026-11-29). "unos 1 s" no es correcto en español. `here`: es el tiempo
// medido en este equipo (#52), redondeado y nunca menos de 1 s.
export function aboutSeconds(
  seconds: number,
  lang: Lang,
  here = false,
): string {
  const shown = Math.max(1, Math.round(seconds));
  if (lang === 'en') return `about ${shown} s${here ? ' here' : ''}`;
  const text = shown === 1 ? '1 s aprox.' : `unos ${shown} s`;
  return here ? `${text} aquí` : text;
}
