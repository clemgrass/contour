import {
  createComposer,
  readPhoto,
  type Background,
  type Composed,
  type Composer,
  type InputError,
  type MaskData,
  type Photo,
} from '../image';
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
  // El fondo vale para el resultado; cambiarlo recompone sin volver a quitar
  // el fondo (spec de la app, "Fondo").
  background: Background;
  composing: boolean;
  downloaded: boolean;
}

export interface SessionDeps {
  readPhoto: (file: File) => Promise<Result<Photo, InputError>>;
  loadSegmenter: () => Promise<Segmenter | null>;
  createComposer: () => Composer;
}

// La vista previa mide como máximo esto por lado: nunca se dibuja el
// original de 50 MP (spec de la app, "Salida" > "Memoria").
const PREVIEW_MAX = 1024;

export function createSession(
  deps: SessionDeps = { readPhoto, loadSegmenter, createComposer },
) {
  let photo = $state<CurrentPhoto | null>(null);
  // Fuera de $state: un ImageBitmap no se vuelve reactivo.
  let preview = $state.raw<ImageBitmap | null>(null);
  // El PNG ya codificado y su vista previa: se codifica al quedar lista,
  // no al descargar (spec de la app, "Guardar todo").
  let result = $state.raw<Composed | null>(null);
  let controller: AbortController | null = null;
  let segmenter: Promise<Segmenter | null> | null = null;
  let composer: Composer | null = null;
  // El original y la máscara, para recomponer con otro fondo.
  let source: { file: File; mask: MaskData } | null = null;
  // Cada composición lleva un número: limpiar invalida la que esté en curso.
  let composition = 0;
  // Una composición a la vez y solo el último fondo esperando: arrastrar en
  // el selector de color no lanza decenas de composiciones de 50 MP en
  // paralelo (celular de 4 GB, ADR 0011).
  let inFlight = false;
  let waiting: Background | null = null;
  // El fondo del resultado que se muestra: si otro fondo falla, se vuelve a
  // este y se conserva el PNG anterior.
  let shown: Background = { kind: 'transparent' };

  const getComposer = () => (composer ??= deps.createComposer());

  function setResult(next: Composed | null) {
    result?.preview.close();
    result = next;
  }

  function clear() {
    controller?.abort();
    controller = null;
    composition += 1;
    inFlight = false;
    waiting = null;
    preview?.close();
    preview = null;
    setResult(null);
    composer?.dispose();
    composer = null;
    source = null;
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
      background: { kind: 'transparent' },
      composing: false,
      downloaded: false,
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
    let open = true;
    const release = () => {
      if (open) bitmap.close();
      open = false;
    };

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
      // El worker decodifica su propia copia: esta ya no hace falta.
      release();
      if (signal.aborted) return;
      if (!mask.ok) return fail(current, { kind: 'unexpected' });

      // Compone y codifica antes de marcarla lista.
      source = { file, mask: mask.value };
      const composed = await getComposer().compose(
        file,
        mask.value,
        current.background,
        PREVIEW_MAX,
      );
      if (signal.aborted) {
        if (composed.ok) composed.value.preview.close();
        return;
      }
      if (!composed.ok) return fail(current, { kind: 'unexpected' });
      setResult(composed.value);
      shown = $state.snapshot(current.background);

      current.status = nextStatus(current.status, 'finish');
      move(current, 'ready', 1);
    } catch {
      if (!signal.aborted) fail(current, { kind: 'unexpected' });
    } finally {
      // También si el motor lanza: el intervalo nunca queda corriendo.
      clearInterval(ticker);
      release();
    }
  }

  async function recompose(current: CurrentPhoto, from: typeof source) {
    if (!from) return;
    inFlight = true;
    current.composing = true;
    let background = $state.snapshot(current.background);
    let composed: Awaited<ReturnType<Composer['compose']>>;
    for (;;) {
      const mine = ++composition;
      composed = await getComposer().compose(
        from.file,
        from.mask,
        background,
        PREVIEW_MAX,
      );
      // Se limpió mientras tanto: esta composición ya no vale.
      if (mine !== composition) {
        if (composed.ok) composed.value.preview.close();
        return;
      }
      // Llegó otro fondo: se descarta esta y se compone solo el último.
      if (!waiting) break;
      if (composed.ok) composed.value.preview.close();
      background = waiting;
      waiting = null;
    }
    inFlight = false;
    current.composing = false;
    if (!composed.ok) {
      // Se conserva el resultado anterior y su fondo.
      current.background = shown;
      return;
    }
    setResult(composed.value);
    shown = background;
  }

  return {
    get photo() {
      return photo;
    },
    get result() {
      return result;
    },
    // Hay que avisar al salir: una foto en proceso, o lista sin descargar
    // (spec de la app, "Salir de la página").
    get hasUnsaved() {
      if (!photo) return false;
      if (photo.status === 'done') return !photo.downloaded;
      return photo.status !== 'failed';
    },
    setBackground(background: Background) {
      if (!photo || photo.status !== 'done') return;
      photo.background = background;
      // Otro fondo es otro PNG: hay que volver a descargarlo.
      photo.downloaded = false;
      if (inFlight) {
        waiting = $state.snapshot(background);
        return;
      }
      void recompose(photo, source);
    },
    markDownloaded() {
      if (photo) photo.downloaded = true;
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
