import { clearStoredModels, hasStoredModels } from '../segmentation';
import { BATCH_LOCK, type BatchLocks } from './batch-lock';
import { t, type Lang } from './i18n';
import { forgetOffline, hasOffline } from './offline/register';
import { readPref, removePref } from './prefs';

// "Guardado en este navegador" y "Borrar" en la página de privacidad (#76,
// docs/specs/2026-12-04-boton-borrar.md). Corre sin el motor: borra OPFS,
// la copia sin conexión y la respuesta a "Guardar". El tema y el idioma se
// quedan.

export interface EraseDeps {
  locks: (BatchLocks & Pick<LockManager, 'query'>) | null;
  // Lo que el navegador dice que ocupa el sitio (aproximado).
  usage: () => Promise<number>;
  hasModels: () => Promise<boolean>;
  hasOffline: () => Promise<boolean>;
  saveAnswer: () => string | null;
  clearModels: () => Promise<void>;
  forgetOffline: () => Promise<void>;
  forgetAnswer: () => void;
}

export function browserEraseDeps(): EraseDeps {
  let locks: EraseDeps['locks'] = null;
  try {
    locks = globalThis.navigator?.locks ?? null;
  } catch {
    // Sin Web Locks se borra sin mirar otras pestañas.
  }
  return {
    locks,
    usage: async () => (await navigator.storage.estimate()).usage ?? 0,
    hasModels: () => hasStoredModels(),
    hasOffline: () => hasOffline(),
    saveAnswer: () => readPref('contour:save-model'),
    clearModels: () => clearStoredModels(),
    forgetOffline: () => forgetOffline(),
    forgetAnswer: () => removePref('contour:save-model'),
  };
}

// En MB de 1 000 000 bytes, como la pregunta de "Guardar".
export function formatStored(bytes: number, lang: Lang): string {
  const messages = t(lang);
  const mb = Math.round(bytes / 1_000_000);
  return mb < 1
    ? messages.storedSizeSmall
    : messages.storedSizeMb.replace('{mb}', String(mb));
}

export async function readStored(
  deps: EraseDeps,
): Promise<{ stored: boolean; bytes: number }> {
  const [models, offline, bytes] = await Promise.all([
    deps.hasModels(),
    deps.hasOffline().catch(() => false),
    deps.usage().catch(() => 0),
  ]);
  return { stored: models || offline || deps.saveAnswer() !== null, bytes };
}

// Otra pestaña tiene un lote en curso (batch-lock.ts).
export async function batchBusy(
  locks: Pick<LockManager, 'query'> | null,
): Promise<boolean> {
  if (!locks) return false;
  const { held = [] } = await locks.query();
  return held.some((lock) => lock.name === BATCH_LOCK);
}

// Primero la respuesta: las otras pestañas se enteran y dejan de guardar.
// Después, el modelo y la copia sin conexión: si uno falla, el otro se borra
// igual.
export async function eraseStored(
  deps: EraseDeps,
): Promise<'done' | 'busy' | 'failed'> {
  const erase = async () => {
    deps.forgetAnswer();
    const results = await Promise.allSettled([
      deps.clearModels(),
      deps.forgetOffline(),
    ]);
    return results.every((result) => result.status === 'fulfilled')
      ? ('done' as const)
      : ('failed' as const);
  };
  if (!deps.locks) return erase();
  try {
    return await deps.locks.request(
      BATCH_LOCK,
      { mode: 'exclusive', ifAvailable: true },
      (lock) => (lock ? erase() : ('busy' as const)),
    );
  } catch {
    // El navegador niega la Locks API (datos del sitio bloqueados): se borra
    // sin revisar otras pestañas, como sin Web Locks.
    return erase();
  }
}
