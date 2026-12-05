import {
  QUALITIES,
  type Mask,
  type ModelState,
  type PrepareProgress,
  type Quality,
  type Segmenter,
} from '../types';

// FakeSegmenter: máscaras sintéticas y deterministas para construir y probar
// sin el modelo (ADR 0005, 0009). Solo existe en el build de pruebas
// (`--mode e2e`): segmentation/index.ts lo carga con import() y Vite lo deja
// fuera de producción. test/e2e/builds.spec.ts busca esta marca en los dos
// builds.
export const FAKE_MARKER = 'contour-fake-segmenter';

export interface FakeOptions {
  // `slow` deja ver la pantalla de procesando en los tests.
  pace: 'fast' | 'slow';
  // Las calidades cuya máscara sale vacía (ADR 0024): todas con
  // `?fake=empty`, solo Normal con `?fake=empty-normal` (#46).
  empty?: readonly Quality[];
  // Errores del motor (#52). `fail`: la primera descarga falla así y la
  // siguiente funciona, para probar Reintentar.
  fail?: 'download-failed' | 'integrity-failed';
  // `segment` se queda sin memoria, salvo con Rápido.
  oom?: boolean;
  // `segment` lanza un Error, para "Copiar diagnóstico" (#78).
  throws?: boolean;
  // Con "Guardar", avisa que no hay espacio (`onStorageFull`), una vez: al
  // responder "Guardar", o al terminar una descarga si ya estaba respondido
  // (`keep`), como el motor real.
  storageFull?: boolean;
  onStorageFull?: () => void;
  keep?: boolean | null;
  // Todas las calidades empiezan guardadas (`stored`), para probar la
  // preparación anticipada (52b).
  stored?: boolean;
  // El motor tarda 600 ms en cargar, como el import() del real: deja ver
  // "Abriendo la foto…" (52b). Lo aplica `loadSegmenter`.
  slowOpen?: boolean;
  // Sin conexión, una calidad que falta no se puede bajar. Por omisión,
  // `navigator.onLine`.
  online?: () => boolean;
}

const SIZE = 320;
const DOWNLOAD_BYTES = 73_000_000;
const DOWNLOAD_STEPS = 4;
const DELAYS = {
  fast: { download: 50, assemble: 50, segment: 100 },
  slow: { download: 600, assemble: 600, segment: 3000 },
};

export function readFakeOptions(search: string): FakeOptions {
  const fake = new URLSearchParams(search).get('fake');
  if (fake === 'slow') return { pace: 'slow' };
  if (fake === 'slow-open') return { pace: 'slow', slowOpen: true };
  if (fake === 'empty') return { pace: 'fast', empty: QUALITIES };
  if (fake === 'empty-normal') return { pace: 'fast', empty: ['normal'] };
  if (fake === 'download-failed' || fake === 'integrity-failed') {
    return { pace: 'fast', fail: fake };
  }
  if (fake === 'oom') return { pace: 'fast', oom: true };
  if (fake === 'throw') return { pace: 'fast', throws: true };
  if (fake === 'storage-full') return { pace: 'fast', storageFull: true };
  if (fake === 'stored') return { pace: 'fast', stored: true };
  return { pace: 'fast' };
}

// Espera `ms` o hasta que se aborte. Devuelve false si se abortó.
function wait(ms: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve(false);
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

// Una elipse centrada con un borde suave de unos 2 px.
function ellipseMask(): Mask {
  const alpha = new Uint8ClampedArray(SIZE * SIZE);
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const rx = SIZE * 0.35;
  const ry = SIZE * 0.42;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const r = Math.hypot((x + 0.5 - cx) / rx, (y + 0.5 - cy) / ry);
      const inside = (1 - r) * Math.min(rx, ry);
      alpha[y * SIZE + x] = Math.round(
        Math.min(1, Math.max(0, inside / 2 + 0.5)) * 255,
      );
    }
  }
  return { width: SIZE, height: SIZE, alpha };
}

export function createFakeSegmenter(
  options: FakeOptions,
): Segmenter & { name: string } {
  const delays = DELAYS[options.pace];
  const states = new Map<Quality, ModelState>(
    options.stored ? QUALITIES.map((quality) => [quality, 'stored']) : [],
  );
  // Playwright ve qué calidades quedaron listas en `data-fake-ready` de
  // `<html>`: así sabe que se prepararon antes de elegir la foto (52b).
  const markReady = (quality: Quality) => {
    const root = globalThis.document?.documentElement;
    if (!root) return;
    const ready = new Set(root.dataset.fakeReady?.split(' ') ?? []);
    ready.add(quality);
    root.dataset.fakeReady = [...ready].join(' ');
  };
  const status = (quality: Quality): ModelState =>
    states.get(quality) ?? 'absent';
  const aborted = { ok: false, error: { kind: 'aborted' } } as const;
  const online =
    options.online ?? (() => globalThis.navigator?.onLine !== false);
  let failed = false;
  let keep = options.keep ?? null;
  let warned = false;
  const warnFull = () => {
    if (keep !== true || !options.storageFull || warned) return;
    warned = true;
    options.onStorageFull?.();
  };

  return {
    name: FAKE_MARKER,
    status,
    async prepare(quality, onProgress, signal) {
      if (status(quality) === 'absent' || status(quality) === 'failed') {
        if (!online()) {
          states.set(quality, 'failed');
          return { ok: false, error: { kind: 'offline' } };
        }
        states.set(quality, 'downloading');
        for (let step = 1; step <= DOWNLOAD_STEPS; step++) {
          if (!(await wait(delays.download, signal))) {
            states.set(quality, 'absent');
            return aborted;
          }
          const progress: PrepareProgress = {
            phase: 'download',
            loaded: (DOWNLOAD_BYTES * step) / DOWNLOAD_STEPS,
            total: DOWNLOAD_BYTES,
          };
          onProgress(progress);
        }
        if (options.fail && !failed) {
          failed = true;
          states.set(quality, 'failed');
          return { ok: false, error: { kind: options.fail } };
        }
        warnFull();
      }
      if (status(quality) !== 'ready') {
        states.set(quality, 'assembling');
        onProgress({ phase: 'assemble' });
        if (!(await wait(delays.assemble, signal))) {
          states.set(quality, 'stored');
          return aborted;
        }
        states.set(quality, 'ready');
        markReady(quality);
      }
      return { ok: true, value: undefined };
    },
    async segment(_image, quality, signal) {
      if (!(await wait(delays.segment, signal))) return aborted;
      if (options.throws) throw new Error('fake: segment threw');
      if (options.empty?.includes(quality))
        return { ok: false, error: { kind: 'no-subject' } };
      if (options.oom && quality !== 'fast')
        return { ok: false, error: { kind: 'out-of-memory' } };
      return { ok: true, value: ellipseMask() };
    },
    // El fake no guarda nada; con `storageFull`, "Guardar" avisa que no hay
    // espacio.
    // El fake no deja trabajo corriendo después de un abort.
    idle: () => Promise.resolve(),
    keepStored(value) {
      keep = value;
      warnFull();
    },
    release(quality) {
      if (status(quality) === 'ready') states.set(quality, 'stored');
    },
    clearStored() {
      states.clear();
      return Promise.resolve();
    },
  };
}
