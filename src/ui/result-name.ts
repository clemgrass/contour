import { t, type Lang } from './i18n';

// `<nombre original sin extensión>-sin-fondo.png` (spec de la app, "Salida").
// Un punto al inicio no marca una extensión: `.png` es el nombre entero.
export function resultFileName(name: string, lang: Lang): string {
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  return `${base}-${t(lang).resultSuffix}.png`;
}
