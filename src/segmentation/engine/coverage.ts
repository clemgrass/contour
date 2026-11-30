import type { Mask } from '../types';

// Máscara vacía (ADR 0024): si menos del 0,2 % de los píxeles queda en
// primer plano (alfa ≥ 128), no hay un sujeto claro y la foto termina con
// `no-subject`.

export const EMPTY_SHARE = 0.002;

export function isEmptyMask(mask: Mask): boolean {
  let foreground = 0;
  for (const value of mask.alpha) if (value >= 128) foreground++;
  return foreground < EMPTY_SHARE * mask.alpha.length;
}
