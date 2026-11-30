import { readPhoto, type InputError, type Photo } from '../image';
import {
  loadSegmenter,
  type Quality,
  type Result,
  type Segmenter,
} from '../segmentation';
import {
  nextStatus,
  overallProgress,
  stepsFor,
  type PhotoStatus,
  type Step,
} from './photo-state';
import { SECONDS } from './quality';

// La foto en curso y su procesamiento (spec de la app, "Flujos" > "Una
// foto"). Una sola foto: la cola llega con el #28. Los errores esperados
// llegan como resultado con tipo; los inesperados se atrapan aquí, en el
// borde (ADR 0005).

export type PhotoError = InputError | { kind: 'unexpected' };

export interface CurrentPhoto {
  name: string;
  status: PhotoStatus;
  error?: PhotoError;
  quality: Quality;
  steps: Step[];
  step: Step;
  fraction: number;
  progress: number;
  download?: { loaded: number; total: number };
}

export interface SessionDeps {
  readPhoto: (file: File) => Promise<Result<Photo, InputError>>;
  loadSegmenter: () => Promise<Segmenter | null>;
}

// La vista previa mide como máximo esto por lado: nunca se dibuja el
// original de 50 MP (spec de la app, "Salida" > "Memoria").
const PREVIEW_MAX = 1024;

export function createSession(
  deps: SessionDeps = { readPhoto, loadSegmenter },
) {
  let photo = $state<CurrentPhoto | null>(null);
  // Fuera de $state: un ImageBitmap no se vuelve reactivo.
  let preview = $state.raw<ImageBitmap | null>(null);
  let controller: AbortController | null = null;
  let segmenter: Promise<Segmenter | null> | null = null;

  function clear() {
    controller?.abort();
    controller = null;
    preview?.close();
    preview = null;
    photo = null;
  }

  function move(current: CurrentPhoto, step: Step, fraction: number) {
    current.step = step;
    current.fraction = fraction;
    current.progress = overallProgress(current.steps, { step, fraction });
  }

  function fail(current: CurrentPhoto, error: PhotoError) {
    current.status = nextStatus(current.status, 'fail');
    current.error = error;
  }

  async function process(file: File, quality: Quality, signal: AbortSignal) {
    photo = {
      name: file.name,
      status: 'queued',
      quality,
      steps: [],
      step: 'segment',
      fraction: 0,
      progress: 0,
    };
    const current = photo;

    let read: Awaited<ReturnType<SessionDeps['readPhoto']>>;
    try {
      read = await deps.readPhoto(file);
    } catch {
      // Inesperado: se atrapa en el borde y se explica (ADR 0005).
      if (!signal.aborted) fail(current, { kind: 'unexpected' });
      return;
    }
    if (signal.aborted) {
      if (read.ok) read.value.bitmap.close();
      return;
    }
    if (!read.ok) return fail(current, read.error);
    const { bitmap } = read.value;

    let ticker: ReturnType<typeof setInterval> | undefined;
    try {
      const scale = Math.min(
        1,
        PREVIEW_MAX / Math.max(bitmap.width, bitmap.height),
      );
      const small = await createImageBitmap(bitmap, {
        resizeWidth: Math.max(1, Math.round(bitmap.width * scale)),
        resizeHeight: Math.max(1, Math.round(bitmap.height * scale)),
        resizeQuality: 'medium',
      });
      if (signal.aborted) return small.close();
      preview = small;

      const engine = await (segmenter ??= deps.loadSegmenter());
      if (signal.aborted) return;
      if (engine === null) return fail(current, { kind: 'unexpected' });

      current.steps = stepsFor(engine.status(quality));
      if (engine.status(quality) !== 'ready') {
        current.status = nextStatus(current.status, 'model-needed');
        move(current, current.steps[0] ?? 'prepare', 0);
        const prepared = await engine.prepare(
          quality,
          (progress) => {
            if (progress.phase === 'download') {
              current.download = progress;
              move(current, 'download', progress.loaded / progress.total);
            } else {
              move(current, 'prepare', 0.5);
            }
          },
          signal,
        );
        if (signal.aborted) return;
        if (!prepared.ok) return fail(current, { kind: 'unexpected' });
      }

      current.status = nextStatus(current.status, 'start');
      move(current, 'segment', 0);
      // La inferencia no informa avance: se estima con el tiempo esperado de
      // la calidad y nunca llega al final antes de terminar.
      const started = performance.now();
      ticker = setInterval(() => {
        const elapsed = (performance.now() - started) / 1000;
        move(current, 'segment', Math.min(0.95, elapsed / SECONDS[quality]));
      }, 100);
      const mask = await engine.segment(bitmap, quality, signal);
      clearInterval(ticker);
      if (signal.aborted) return;
      if (!mask.ok) return fail(current, { kind: 'unexpected' });

      current.status = nextStatus(current.status, 'finish');
      move(current, 'ready', 1);
    } catch {
      if (!signal.aborted) fail(current, { kind: 'unexpected' });
    } finally {
      // También si el motor lanza: el intervalo nunca queda corriendo.
      clearInterval(ticker);
      bitmap.close();
    }
  }

  return {
    get photo() {
      return photo;
    },
    get preview() {
      return preview;
    },
    // Toma la primera foto: el lote llega con el #28.
    add(files: FileList | File[], quality: Quality) {
      const [file] = Array.from(files);
      if (!file) return;
      clear();
      controller = new AbortController();
      void process(file, quality, controller.signal);
    },
    // Cancelar o quitar: la interfaz responde de inmediato y el resultado
    // tardío se descarta (spec de la app, "Cancelar o quitar").
    clear,
  };
}

export type Session = ReturnType<typeof createSession>;
