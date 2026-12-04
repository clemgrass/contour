import { QUALITIES, type Quality } from '../segmentation';

// La marca de caída (#77, docs/specs/2026-12-04-aviso-caida.md). Mientras
// el lote procesa una foto, `sessionStorage` guarda la calidad. Si la
// pestaña se cae por falta de memoria, la marca queda: al recargar, el
// inicio avisa. No lleva nada de la foto. Duplicar la pestaña copia
// `sessionStorage`: la copia puede avisar de más (limitación conocida).

export const CRASH_KEY = 'contour:crash';

export interface CrashMark {
  // Suma un trabajo en curso con esa calidad. La función que devuelve lo
  // quita. La marca dice la calidad más pesada de los que siguen: una
  // inferencia abortada sigue en el worker hasta terminar (revisión del #77).
  start(quality: Quality): () => void;
}

interface CrashEnv {
  storage: Storage | null;
  events: Pick<EventTarget, 'addEventListener'> | null;
}

function browserEnv(): CrashEnv {
  let storage: Storage | null = null;
  try {
    storage = globalThis.sessionStorage ?? null;
  } catch {
    // Almacenamiento bloqueado: sin marca.
  }
  const events =
    typeof globalThis.addEventListener === 'function' ? globalThis : null;
  return { storage, events };
}

// Escribir y borrar nunca lanzan: sin `sessionStorage` no hay aviso, y la
// app sigue igual.
function write(storage: Storage | null, quality: Quality) {
  try {
    storage?.setItem(
      CRASH_KEY,
      JSON.stringify({ quality, startedAt: Date.now() }),
    );
  } catch {
    // Sin espacio o bloqueado.
  }
}

function remove(storage: Storage | null) {
  try {
    storage?.removeItem(CRASH_KEY);
  } catch {
    // Bloqueado: no había marca.
  }
}

export function createCrashMark(env: CrashEnv = browserEnv()): CrashMark {
  // Los trabajos en curso, aunque `pagehide` haya borrado la marca del
  // almacenamiento.
  const running = new Set<{ quality: Quality }>();
  let listening = false;

  // La más pesada en curso, o null.
  const heaviest = (): Quality | null => {
    let found: Quality | null = null;
    for (const { quality } of running) {
      if (
        found === null ||
        QUALITIES.indexOf(quality) > QUALITIES.indexOf(found)
      ) {
        found = quality;
      }
    }
    return found;
  };
  const sync = () => {
    const quality = heaviest();
    if (quality) write(env.storage, quality);
    else remove(env.storage);
  };

  // Al salir de la página no hubo caída. Si vuelve del bfcache con la foto
  // en curso, la marca se escribe de nuevo.
  function listen() {
    if (listening || !env.events) return;
    listening = true;
    env.events.addEventListener('pagehide', () => remove(env.storage));
    env.events.addEventListener('pageshow', (event) => {
      if ((event as PageTransitionEvent).persisted && running.size > 0) {
        sync();
      }
    });
  }

  return {
    start(quality) {
      listen();
      const mine = { quality };
      running.add(mine);
      sync();
      return () => {
        if (!running.delete(mine)) return;
        sync();
      };
    },
  };
}

const isQuality = (value: unknown): value is Quality =>
  QUALITIES.includes(value as Quality);

// Lee la marca y la borra: el aviso sale una sola vez. Una marca ilegible
// se borra sin avisar.
export function readCrash(storage?: Storage | null): Quality | null {
  const target = storage === undefined ? browserEnv().storage : storage;
  let raw: string | null;
  try {
    raw = target?.getItem(CRASH_KEY) ?? null;
  } catch {
    return null;
  }
  if (raw === null) return null;
  remove(target);
  try {
    const value: unknown = JSON.parse(raw);
    const quality =
      typeof value === 'object' && value !== null
        ? (value as { quality?: unknown }).quality
        : undefined;
    return isQuality(quality) ? quality : null;
  } catch {
    return null;
  }
}

// Qué probar después de una caída (spec, "Consejo según la calidad").
export function crashAdvice(
  quality: Quality,
): 'crashAdviceDetail' | 'crashAdviceNormal' | 'crashAdviceFast' {
  if (quality === 'detail') return 'crashAdviceDetail';
  if (quality === 'normal') return 'crashAdviceNormal';
  return 'crashAdviceFast';
}

// La calidad que viene marcada después de una caída.
export function lighterQuality(quality: Quality): Quality {
  return quality === 'detail' ? 'normal' : 'fast';
}
