// Preferencias guardadas en el navegador: tema, idioma y la respuesta a
// "¿Guardar la calidad?" (spec de la app, "Privacidad"; ADR 0023) y la oferta
// de instalar (#72). En una ventana privada o con el almacenamiento bloqueado,
// cualquier acceso puede lanzar: entonces la app funciona igual y no recuerda
// nada.

export type PrefKey =
  | 'contour:theme'
  | 'contour:lang'
  | 'contour:save-model'
  | 'contour:install-offer';

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function readPref(
  key: PrefKey,
  storage: Storage | null = defaultStorage(),
): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writePref(
  key: PrefKey,
  value: string,
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Sin almacenamiento la preferencia vale solo para esta visita.
  }
}

export function removePref(
  key: PrefKey,
  storage: Storage | null = defaultStorage(),
): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Sin almacenamiento no había nada que quitar.
  }
}
