import { en } from './en';
import { es, type Messages } from './es';

export type { Messages };

// Idiomas de la página (ADR 0019): `/` en español y `/en/` en inglés.
export type Lang = 'es' | 'en';

export const LANGS: readonly Lang[] = ['es', 'en'];

const messages: Record<Lang, Messages> = { es, en };

export function t(lang: Lang): Messages {
  return messages[lang];
}

// El idioma llega en `<html lang>`, escrito por el prerender (ADR 0020).
export function parseLang(value: string): Lang {
  if (value === 'es' || value === 'en') return value;
  throw new Error(`Idioma desconocido en <html lang>: "${value}"`);
}
