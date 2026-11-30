import type { Lang } from './index';

// Cuándo sugerir la otra versión de la página (ADR 0019). Nunca redirige:
// solo decide si aparece el aviso.

// El primer idioma de la lista que es español o inglés, por su prefijo
// (`es-CL` → `es`). Un idioma como `est` no cuenta.
export function firstSupported(languages: readonly string[]): Lang | null {
  for (const tag of languages) {
    const base = tag.toLowerCase().split('-')[0];
    if (base === 'es' || base === 'en') return base;
  }
  return null;
}

// La otra versión, si el navegador prefiere ese idioma y la persona no eligió
// antes el de esta página.
export function suggestedLang(
  page: Lang,
  languages: readonly string[],
  saved: string | null,
): Lang | null {
  const preferred = firstSupported(languages);
  if (preferred === null || preferred === page || saved === page) return null;
  return preferred;
}
