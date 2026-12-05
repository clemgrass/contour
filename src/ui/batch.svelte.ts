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
  type ModelError,
  type ModelState,
  type Quality,
  type Result,
  type SegmentError,
  type Segmenter,
} from '../segmentation';
import { nextQueued, recomposeOrder } from './batch';
import { createBatchLock, type BatchLock } from './batch-lock';
import { createCrashMark, type CrashMark } from './crash-mark';
import {
  nextStatus,
  overallProgress,
  stepsFor,
  type PhotoStatus,
  type Step,
} from './photo-state';
import { isQualityError, type PhotoError } from './errors';
import { SECONDS } from './quality';
import { addSample, average } from './timing';
import { readSaveModel } from './save-model';

// El lote (docs/specs/2026-11-30-lote.md): fotos en el orden en que llegaron,
// procesadas de a una, y un fondo para todas. Los errores esperados llegan
// como resultado con tipo; los inesperados se atrapan aquí, en el borde
// (ADR 0005).
//
// Memoria (celular de 4 GB):
// - una foto en cola es su `File`: se decodifica cuando le toca;
// - hay un solo carril de composición, con una foto completa a la vez.

// Los tipos viven en errors.ts, junto a sus mensajes (#52).
export type { DownloadErrorKind, PhotoError } from './errors';

export interface BatchPhoto {
  id: number;
  name: string;
  status: PhotoStatus;
  error?: PhotoError;
  quality: Quality;
  // Se rehízo con una calidad propia: el chip ya no la cambia (decisión del
  // usuario, docs/specs/2026-12-02-cambiar-calidad.md).
  ownQuality: boolean;
  steps: Step[];
  step: Step;
  fraction: number;
  progress: number;
  download?: { loaded: number; total: number };
  // Vista previa de ≤ 1024 px y miniatura de ≤ 80 px: nunca el original.
  thumb: ImageBitmap | null;
  preview: ImageBitmap | null;
  // El tamaño que tendrá la vista previa, leído de la cabecera antes de
  // decodificar: la vista reserva el marco con él (auditoría visual, V1).
  // `null` antes de leerla y si la foto falla.
  size: { width: number; height: number } | null;
  // El PNG ya codificado: se codifica al quedar lista, no al descargar.
  result: Composed | null;
  // El fondo con que se compuso `result`.
  composedWith: Background | null;
  // Hay un PNG con otro fondo en camino.
  composing: boolean;
  downloaded: boolean;
}

// Lo que el diagnóstico (#78) sabe de una foto: su tamaño y la excepción
// que causó su error, si hubo una.
export interface PhotoDetails {
  width: number | null;
  height: number | null;
  bytes: number;
  cause: unknown;
}

export interface SessionDeps {
  readPhoto: (
    file: File,
    onSize?: (size: { width: number; height: number }) => void,
  ) => Promise<Result<Photo, InputError>>;
  // `keep`: la respuesta guardada a "¿Guardar la calidad?" (ADR 0023).
  // `onStorageFull`: no hubo espacio para guardar la calidad (#52).
  loadSegmenter: (options: {
    keep: boolean | null;
    onStorageFull?: () => void;
  }) => Promise<Segmenter | null>;
  createComposer: () => Composer;
  // Por omisión, `navigator.onLine`.
  online?: () => boolean;
  // Reloj en ms para medir "Quitando el fondo". Por omisión,
  // `performance.now()`.
  now?: () => number;
  // Avisa cada vez que la página se oculta. Por omisión, `visibilitychange`.
  onHidden?: (listener: () => void) => void;
  // El bloqueo del lote (#76): se toma antes de procesar y se suelta cuando
  // no queda nada que correr. Sin él, no se bloquea nada.
  batchLock?: BatchLock;
  // La marca de caída (#77). Sin ella, no se marca nada.
  crashMark?: CrashMark;
}

function onPageHidden(listener: () => void) {
  if (typeof document === 'undefined') return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') listener();
  });
}

// La vista previa mide como máximo esto por lado (spec de la app, "Salida" >
// "Memoria"). La miniatura, 80 px: 40 px CSS en pantallas de alta densidad.
const PREVIEW_MAX = 1024;
const THUMB_MAX = 80;

const TRANSPARENT: Background = { kind: 'transparent' };
const keyOf = (background: Background | null) =>
  background === null
    ? ''
    : background.kind === 'color'
      ? background.color
      : 'transparent';
const plain = (background: Background): Background =>
  background.kind === 'color'
    ? { kind: 'color', color: background.color }
    : { kind: 'transparent' };

// Ancho y alto que caben en `max` px por lado, sin agrandar.
function fitted(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

// El tamaño de la vista previa de una foto de `width` × `height`.
export function previewSize(width: number, height: number) {
  return fitted(width, height, PREVIEW_MAX);
}

function resized(source: ImageBitmap, max: number): Promise<ImageBitmap> {
  const size = fitted(source.width, source.height, max);
  return createImageBitmap(source, {
    resizeWidth: size.width,
    resizeHeight: size.height,
    resizeQuality: 'medium',
  });
}

export function createBatch(
  deps: SessionDeps = {
    readPhoto,
    loadSegmenter,
    createComposer,
    batchLock: createBatchLock(),
    crashMark: createCrashMark(),
  },
) {
  let items = $state<BatchPhoto[]>([]);
  // La respuesta a "¿Guardar la calidad?": la usa el motor al cargarse.
  let saveModel: boolean | null = null;
  let selectedId = $state<number | null>(null);
  let background = $state<Background>(TRANSPARENT);
  let nextId = 0;

  // Fuera del estado a propósito: lo que no se dibuja no necesita ser
  // reactivo.
  /* eslint-disable svelte/prefer-svelte-reactivity */
  const files = new Map<number, File>();
  const masks = new Map<number, MaskData>();
  const controllers = new Map<number, AbortController>();
  // Las composiciones que fallaron con un fondo: no se reintentan en bucle.
  const failedWith = new Map<number, string>();
  // Para "Copiar diagnóstico" (#78): el tamaño de cada foto y la excepción
  // que causó su error. Nunca la foto ni su nombre.
  const details = new Map<number, PhotoDetails>();
  /* eslint-enable svelte/prefer-svelte-reactivity */
  // El armado adelantado (52b) con su propio controlador: se corta cuando
  // el lote deja esa calidad (revisión final).
  let warm: { quality: Quality; controller: AbortController } | null = null;

  // Si cargar el motor falla, no queda guardado: la próxima foto lo vuelve a
  // intentar (#52).
  let segmenter: Promise<Segmenter | null> | null = null;
  // El último error al cargar el motor, para "Copiar diagnóstico" (#30).
  let lastEngineError: unknown = null;
  // El motor ya cargado, para leer su estado sin esperar (#78).
  let loaded: Segmenter | null = null;
  const online = deps.online ?? (() => navigator.onLine);
  const now = deps.now ?? (() => performance.now());
  // Las veces que la página se ocultó: con la pestaña atrás el celular la
  // congela, y una medida que lo cruza no es el tiempo del equipo.
  let hides = 0;
  (deps.onHidden ?? onPageHidden)(() => hides++);
  // Segundos de "Quitando el fondo" de las últimas fotos listas, por
  // calidad. Solo en esta visita (#52, docs/specs/2026-12-02-progreso-motor.md).
  const samples = $state<Partial<Record<Quality, number[]>>>({});
  const measured = $derived.by(() => {
    const result: Partial<Record<Quality, number>> = {};
    for (const [quality, list] of Object.entries(samples)) {
      const value = average(list);
      if (value !== null) result[quality as Quality] = value;
    }
    return result;
  });
  // Por calidad, la foto cuyo error de la calidad la pausó. Solo esperan las
  // fotos en cola con esa calidad: las de otra calidad siguen.
  let pausedBy = $state<Partial<Record<Quality, number>>>({});
  const pauseHolder = (quality: Quality) => {
    const id = pausedBy[quality];
    return id === undefined ? undefined : find(id);
  };
  // Quita la pausa que sostiene esta foto, si sostiene alguna.
  function unpause(id: number) {
    for (const [quality, holder] of Object.entries(pausedBy)) {
      if (holder === id) delete pausedBy[quality as Quality];
    }
  }
  // No hubo espacio para guardar la calidad en esta visita.
  let storageFull = $state(false);
  let composer: Composer | null = null;
  const getComposer = () => (composer ??= deps.createComposer());

  // Un solo carril: cada composición espera a que termine la anterior.
  let lane: Promise<unknown> = Promise.resolve();
  function inLane<T>(job: () => Promise<T>): Promise<T> {
    const run = lane.then(job);
    lane = run.catch(() => undefined);
    return run;
  }

  const find = (id: number) => items.find((photo) => photo.id === id);

  function closeAll(photo: BatchPhoto) {
    photo.thumb?.close();
    photo.preview?.close();
    photo.result?.preview.close();
  }

  function setResult(photo: BatchPhoto, composed: Composed, used: Background) {
    photo.result?.preview.close();
    photo.result = composed;
    // Un fondo que falló antes y ahora se compuso vuelve a valer.
    failedWith.delete(photo.id);
    photo.composedWith = used;
    photo.composing = keyOf(used) !== keyOf(background);
    // Otro PNG: hay que volver a descargarlo.
    photo.downloaded = false;
  }

  function move(photo: BatchPhoto, step: Step, fraction: number) {
    photo.step = step;
    photo.fraction = fraction;
    photo.progress = overallProgress(photo.steps, { step, fraction });
  }

  // `cause`: lo que se lanzó, para el diagnóstico. Un error esperado no
  // trae causa.
  function fail(photo: BatchPhoto, error: PhotoError, cause: unknown = null) {
    const detail = details.get(photo.id);
    if (detail) detail.cause = cause;
    photo.status = nextStatus(photo.status, 'fail');
    photo.error = error;
    // Sin marco reservado: el error no muestra una foto (V1).
    photo.size = null;
  }

  // Un error del motor, con su tipo. Los de la calidad pausan las fotos en
  // cola con esa calidad; `out-of-memory` al procesar es solo de esta foto.
  // `loading`: falló al cargar la calidad. Sin memoria ahí también es de la
  // calidad y pausa (revisión final).
  function failEngine(
    photo: BatchPhoto,
    kind: ModelError['kind'] | SegmentError['kind'],
    loading = false,
    cause: unknown = null,
  ) {
    switch (kind) {
      case 'offline':
      case 'download-failed':
      case 'integrity-failed':
        fail(photo, { kind });
        pausedBy[photo.quality] = photo.id;
        return;
      case 'out-of-memory':
        if (loading) {
          fail(photo, { kind, quality: photo.quality, loading: true });
          pausedBy[photo.quality] = photo.id;
        } else {
          fail(photo, { kind, quality: photo.quality });
        }
        return;
      case 'no-subject':
        fail(photo, { kind });
        return;
      // `aborted` no llega aquí: la foto ya se quitó o volvió a la cola.
      case 'aborted':
      case 'unexpected':
        fail(photo, { kind: 'unexpected' }, cause);
        return;
    }
  }

  function resume() {
    pausedBy = {};
    pump();
  }

  // Si la carga falla, no queda guardada: la próxima foto lo vuelve a
  // intentar, aunque la foto que la pidió ya no esté (#52).
  function loadEngine(): Promise<Segmenter | null> {
    const attempt: Promise<Segmenter | null> = deps
      .loadSegmenter({
        // Sin respuesta, se lee de nuevo: otra pestaña pudo responder.
        keep: saveModel ?? readSaveModel(),
        onStorageFull: () => (storageFull = true),
      })
      .catch((error: unknown) => {
        lastEngineError = error;
        return null;
      })
      .then((engine) => {
        if (engine === null && segmenter === attempt) segmenter = null;
        if (engine !== null) loaded = engine;
        return engine;
      });
    return attempt;
  }

  // Compone en el carril con el fondo vigente al momento de empezar. Si la
  // foto se quitó mientras esperaba, no compone nada.
  function compose(id: number, signal?: AbortSignal) {
    return inLane(async () => {
      const file = files.get(id);
      const mask = masks.get(id);
      if (signal?.aborted || !file || !mask || !find(id)) return null;
      const used = plain(background);
      const composed = await getComposer().compose(
        file,
        mask,
        used,
        PREVIEW_MAX,
      );
      return { composed, used };
    });
  }

  // La marca de caída (#77) mientras se procesa la foto: si la pestaña se
  // cae, la próxima carga avisa. Se quita por cualquier salida, pero recién
  // cuando el motor queda libre: una inferencia abortada sigue en el worker
  // (ORT no se corta a mitad). Esperarlo no frena la cola.
  async function marked(id: number) {
    const photo = find(id);
    const stop = photo ? deps.crashMark?.start(photo.quality) : undefined;
    try {
      await process(id);
    } finally {
      if (stop) void engineIdle().then(stop);
    }
  }

  // Sin motor cargado, no hay nada corriendo.
  async function engineIdle() {
    try {
      await (await segmenter)?.idle();
    } catch {
      // El motor no cargó: no hay inferencia.
    }
  }

  async function process(id: number) {
    const photo = find(id);
    const file = files.get(id);
    if (!photo || !file) return;
    const controller = new AbortController();
    controllers.set(id, controller);
    const { signal } = controller;

    // Decodificar es lo que más memoria pide: nunca dos a la vez, tampoco
    // si se quitó la foto en curso y su decodificación sigue (`decoding`).
    let bitmap: ImageBitmap;
    decoding += 1;
    try {
      let read: Awaited<ReturnType<SessionDeps['readPhoto']>>;
      try {
        read = await deps.readPhoto(file, (size) => {
          if (!signal.aborted)
            photo.size = previewSize(size.width, size.height);
        });
      } catch (error) {
        // Inesperado: se atrapa en el borde y se explica (ADR 0005).
        if (!signal.aborted) fail(photo, { kind: 'unexpected' }, error);
        return;
      }
      if (signal.aborted) {
        if (read.ok) read.value.bitmap.close();
        return;
      }
      if (!read.ok) return fail(photo, read.error);
      bitmap = read.value.bitmap;
      const detail = details.get(id);
      if (detail) {
        detail.width = bitmap.width;
        detail.height = bitmap.height;
      }
      try {
        const preview = await resized(bitmap, PREVIEW_MAX);
        if (signal.aborted) {
          preview.close();
          bitmap.close();
          return;
        }
        photo.preview?.close();
        photo.preview = preview;
        const thumb = await resized(preview, THUMB_MAX);
        if (signal.aborted) {
          thumb.close();
          bitmap.close();
          return;
        }
        photo.thumb?.close();
        photo.thumb = thumb;
      } catch (error) {
        bitmap.close();
        if (!signal.aborted) fail(photo, { kind: 'unexpected' }, error);
        return;
      }
    } finally {
      decoding -= 1;
      pump();
    }
    let open = true;
    const release = () => {
      if (open) bitmap.close();
      open = false;
    };

    let ticker: ReturnType<typeof setInterval> | undefined;
    try {
      const engine = await (segmenter ??= loadEngine());
      if (signal.aborted) return;
      // Sin conexión, el import() del motor tampoco llega: pausa.
      if (engine === null) {
        if (!online()) return failEngine(photo, 'offline');
        return failEngine(photo, 'unexpected', false, lastEngineError);
      }

      const { quality } = photo;
      photo.steps = stepsFor(engine.status(quality));
      if (engine.status(quality) !== 'ready') {
        photo.status = nextStatus(photo.status, 'model-needed');
        // Si el armado adelantado ya va (`assembling`), no parte de cero.
        if (engine.status(quality) === 'assembling') {
          move(photo, 'prepare', 0.5);
        } else {
          move(photo, photo.steps[0] ?? 'prepare', 0);
        }
        const prepared = await engine.prepare(
          quality,
          (progress) => {
            if (progress.phase === 'download') {
              photo.download = progress;
              move(photo, 'download', progress.loaded / progress.total);
            } else {
              move(photo, 'prepare', 0.5);
            }
          },
          signal,
        );
        if (signal.aborted) return;
        if (!prepared.ok) {
          const { kind, message } = prepared.error;
          return failEngine(photo, kind, true, message ?? null);
        }
      }

      photo.status = nextStatus(photo.status, 'start');
      move(photo, 'segment', 0);
      // La inferencia no informa avance: se estima con el tiempo de este
      // equipo, o el de referencia, y nunca llega al final antes de terminar.
      const expected = measured[quality] ?? SECONDS[quality];
      const started = now();
      const hidesAtStart = hides;
      ticker = setInterval(() => {
        const elapsed = (now() - started) / 1000;
        move(photo, 'segment', Math.min(0.95, elapsed / expected));
      }, 100);
      const mask = await engine.segment(bitmap, quality, signal);
      clearInterval(ticker);
      const seconds = (now() - started) / 1000;
      // El worker decodifica su propia copia: esta ya no hace falta.
      release();
      if (signal.aborted) return;
      if (!mask.ok) {
        const { kind, message } = mask.error;
        return failEngine(photo, kind, false, message ?? null);
      }

      // Compone y codifica antes de marcarla lista.
      masks.set(id, mask.value);
      const done = await compose(id, signal);
      if (signal.aborted || done === null) {
        if (done?.composed.ok) done.composed.value.preview.close();
        return;
      }
      // El worker de composición no informa la excepción: al menos se
      // sabe la etapa (revisión final del #78).
      if (!done.composed.ok) {
        return fail(photo, { kind: 'unexpected' }, 'compose failed');
      }
      setResult(photo, done.composed.value, done.used);
      photo.status = nextStatus(photo.status, 'finish');
      move(photo, 'ready', 1);
      // Solo cuenta una foto que llegó a lista, con la página a la vista.
      if (hides === hidesAtStart) {
        samples[quality] = addSample(samples[quality] ?? [], seconds);
      }
      // Si el fondo cambió mientras componía, se pone al día.
      void recomposeAll();
    } catch (error) {
      if (!signal.aborted) fail(photo, { kind: 'unexpected' }, error);
    } finally {
      // También si el motor lanza: el intervalo nunca queda corriendo.
      clearInterval(ticker);
      release();
      // Si la foto ya volvió a empezar (otra calidad), el controller es el de
      // la ejecución nueva: no se toca.
      if (controllers.get(id) === controller) controllers.delete(id);
    }
  }

  // Una foto a la vez (ADR 0005): al terminar una, sigue la siguiente.
  // Quitar la que está en curso libera su turno de inmediato, aunque el
  // motor tarde en enterarse: `turn` invalida el `finally` de la anterior.
  let runningId: number | null = null;
  let turn = 0;
  let decoding = 0;
  function pump() {
    if (runningId !== null || decoding > 0) return;
    // Las fotos en cola de una calidad en pausa esperan; las demás siguen.
    const id = nextQueued(
      items.filter(
        (photo) =>
          photo.status !== 'queued' || pausedBy[photo.quality] === undefined,
      ),
    );
    if (id === null) {
      deps.batchLock?.release();
      return;
    }
    runningId = id;
    // Le toca: se abre (decodificar y cargar el motor) antes de procesarse.
    const next = find(id);
    if (next) next.status = nextStatus(next.status, 'open');
    const mine = ++turn;
    // Con el bloqueo: la página de privacidad no borra a mitad de un lote, y
    // un lote espera a que termine un borrado (#76). Esperarlo es un paso
    // asíncrono: si entretanto cambió el turno (por ejemplo, otra calidad),
    // esta vuelta ya no procesa. Sin bloqueo, arranca de inmediato.
    const start = () => (mine === turn ? marked(id) : undefined);
    const run = deps.batchLock
      ? deps.batchLock.acquire().then(start)
      : Promise.resolve(start());
    void run.finally(() => {
      if (mine !== turn) return;
      runningId = null;
      pump();
    });
  }

  // Pone al día las fotos listas con el fondo del lote, de a una: primero la
  // abierta. Una composición que llega con un fondo viejo se descarta.
  let recomposing = false;
  async function recomposeAll() {
    if (recomposing) return;
    recomposing = true;
    try {
      for (;;) {
        const target = keyOf(background);
        const order = recomposeOrder(
          items.map((photo) => ({
            id: photo.id,
            status: photo.status,
            background:
              failedWith.get(photo.id) === target
                ? target
                : keyOf(photo.composedWith),
          })),
          target,
          selectedId,
        );
        const id = order[0];
        if (id === undefined) break;
        const done = await compose(id);
        const photo = find(id);
        if (done === null) continue;
        const { composed, used } = done;
        // Se quitó, o el fondo cambió mientras componía: no vale.
        if (!photo || keyOf(used) !== keyOf(background)) {
          if (composed.ok) composed.value.preview.close();
          continue;
        }
        if (!composed.ok) {
          // Se conserva el resultado anterior.
          failedWith.set(id, keyOf(used));
          photo.composing = false;
          continue;
        }
        setResult(photo, composed.value, used);
      }
    } finally {
      recomposing = false;
    }
  }

  // Vuelve a la cola, al final. Se vuelve a decodificar en su turno: la
  // vista previa y la miniatura anteriores se liberan ya.
  // `inPlace`: un error de la calidad se reintenta en su lugar (#52).
  function requeueAtEnd(photo: BatchPhoto, inPlace = false) {
    photo.preview?.close();
    photo.preview = null;
    photo.size = null;
    photo.thumb?.close();
    photo.thumb = null;
    delete photo.error;
    // Los MB de una descarga anterior no valen para la próxima.
    delete photo.download;
    photo.steps = [];
    move(photo, 'segment', 0);
    if (!inPlace) {
      items = [...items.filter((item) => item.id !== photo.id), photo];
    }
    unpause(photo.id);
    pump();
  }

  // Corta el armado adelantado si ya nadie lo espera: ni el chip (`keep`)
  // ni una foto pendiente de esa calidad. Si una foto se sumó, cortarlo solo
  // baja la cuenta de quienes esperan en el motor.
  function releaseWarm(keep?: Quality) {
    if (!warm || warm.quality === keep) return;
    const { quality } = warm;
    const waiting = items.some(
      (photo) =>
        photo.quality === quality &&
        photo.status !== 'done' &&
        photo.status !== 'failed',
    );
    if (!waiting) warm.controller.abort();
  }

  // Reintentar: un error inesperado o de memoria vuelve al final de la cola;
  // uno de la calidad, a su lugar, y reanuda la cola.
  function retry(id: number) {
    const photo = find(id);
    const kind = photo?.error?.kind;
    if (photo?.status !== 'failed' || kind === undefined) return;
    const ofQuality = isQualityError(photo.error);
    if (!ofQuality && kind !== 'unexpected' && kind !== 'out-of-memory') return;
    photo.status = nextStatus(photo.status, 'retry');
    const detail = details.get(id);
    if (detail) detail.cause = null;
    requeueAtEnd(photo, ofQuality);
  }

  function reset() {
    composer?.dispose();
    composer = null;
    background = TRANSPARENT;
    selectedId = null;
  }

  return {
    get items() {
      return items;
    },
    // La calidad que se está bajando, para la pregunta de guardar.
    get downloadingQuality(): Quality | null {
      return (
        items.find(
          (photo) => photo.status === 'waiting-model' && photo.download,
        )?.quality ?? null
      );
    },
    // La respuesta a "¿Guardar la calidad?" (ADR 0023): la usa el motor al
    // cargarse, y si ya está cargado, la recibe.
    setSaveModel(keep: boolean | null) {
      saveModel = keep;
      if (keep === null) return;
      void segmenter?.then((engine) => engine?.keepStored(keep));
    },
    // Otra pestaña borró lo guardado (#76): deja de guardar y borra lo que
    // el motor ya tenía. Sin motor cargado no hay nada que hacer.
    forgetStored() {
      saveModel = null;
      void segmenter?.then((engine) => {
        engine?.keepStored(false);
        return engine?.clearStored();
      });
    },
    get selectedId() {
      return selectedId;
    },
    select(id: number | null) {
      if (id === null || find(id)) selectedId = id;
    },
    get background() {
      return background;
    },
    // El fondo vale para todo el lote: cambiarlo recompone las listas sin
    // volver a quitar el fondo (spec de la app, "Fondo").
    setBackground(next: Background) {
      background = plain(next);
      const target = keyOf(background);
      for (const photo of items) {
        if (photo.status !== 'done') continue;
        photo.downloaded = false;
        photo.composing =
          keyOf(photo.composedWith) !== target &&
          failedWith.get(photo.id) !== target;
      }
      void recomposeAll();
    },
    add(list: FileList | File[], quality: Quality) {
      for (const file of Array.from(list)) {
        const id = ++nextId;
        files.set(id, file);
        details.set(id, {
          width: null,
          height: null,
          bytes: file.size,
          cause: null,
        });
        items.push({
          id,
          name: file.name,
          status: 'queued',
          quality,
          ownQuality: false,
          steps: [],
          step: 'segment',
          fraction: 0,
          progress: 0,
          thumb: null,
          preview: null,
          size: null,
          result: null,
          composedWith: null,
          composing: false,
          downloaded: false,
        });
      }
      pump();
    },
    // Quitar o cancelar: la interfaz responde de inmediato y el resultado
    // tardío se descarta (spec de la app, "Cancelar o quitar").
    remove(id: number) {
      const photo = find(id);
      if (!photo) return;
      controllers.get(id)?.abort();
      closeAll(photo);
      items = items.filter((item) => item.id !== id);
      files.delete(id);
      masks.delete(id);
      failedWith.delete(id);
      details.delete(id);
      if (selectedId === id) selectedId = null;
      if (items.length === 0) reset();
      if (runningId === id) {
        runningId = null;
        turn += 1;
      }
      // Quitar la foto que pausó su calidad la reanuda: la siguiente lo
      // vuelve a intentar, y si falla igual, queda ella con su Reintentar.
      unpause(id);
      releaseWarm();
      pump();
    },
    retry,
    // El promedio en segundos de "Quitando el fondo" de cada calidad medida
    // en esta visita.
    get measured() {
      return measured;
    },
    // Volvió la conexión (App escucha `online` en window): se reintentan
    // las calidades en pausa sin conexión.
    // Preparar antes (52b, docs/specs/2026-12-02-progreso-motor.md): al abrir
    // el selector o arrastrar archivos se carga el motor y, si la calidad
    // está guardada, se prepara. Nunca baja una calidad que falta. Si falla,
    // no muestra nada: la foto que llegue lo vuelve a intentar con su error.
    // La foto que llega se suma a este prepare dentro del motor.
    warmUp(quality: Quality) {
      void (segmenter ??= loadEngine()).then((engine) => {
        // Nunca con una foto en curso: el armado sacaría su sesión o se
        // sumaría a la memoria de su inferencia. Tampoco con la calidad en
        // pausa: repetiría el armado que acaba de fallar (revisión final).
        if (!engine || warm || runningId !== null) return;
        if (pausedBy[quality] !== undefined) return;
        if (engine.status(quality) !== 'stored') return;
        const controller = new AbortController();
        const current = (warm = { quality, controller });
        void engine
          .prepare(
            quality,
            // `stored` puede ser un estado viejo (otra pestaña borró el
            // modelo): no baja nada que la persona no vea.
            (progress) => {
              if (progress.phase === 'download') controller.abort();
            },
            controller.signal,
          )
          .catch(() => undefined)
          .finally(() => {
            if (warm === current) warm = null;
          });
      });
    },
    reconnected() {
      for (const id of Object.values(pausedBy)) {
        if (find(id)?.error?.kind === 'offline') retry(id);
      }
    },
    // Alguna calidad está en pausa por un error de la calidad (#52).
    get paused() {
      return Object.keys(pausedBy).length > 0;
    },
    // Por qué espera una foto en cola: el error de la foto que pausó su
    // calidad, o null si no está en pausa.
    pauseOf(photo: BatchPhoto): PhotoError | null {
      if (photo.status !== 'queued') return null;
      return pauseHolder(photo.quality)?.error ?? null;
    },
    get lastEngineError() {
      return lastEngineError;
    },
    // Para "Copiar diagnóstico" (#78): una copia, para que nadie la cambie.
    detailsOf(id: number): PhotoDetails | null {
      const detail = details.get(id);
      return detail ? { ...detail } : null;
    },
    // Los hilos del motor cargado, si los informa.
    get engineThreads(): number | null {
      const threads = (loaded as { threads?: unknown } | null)?.threads;
      return typeof threads === 'number' ? threads : null;
    },
    // El estado de una calidad en el motor; null sin motor cargado.
    qualityState(quality: Quality): ModelState | null {
      return loaded?.status(quality) ?? null;
    },
    // No hubo espacio para guardar la calidad: la interfaz muestra una nota.
    get storageFull() {
      return storageFull;
    },
    // El chip "Calidad": vale para las fotos en cola y para la que está en
    // curso, que vuelve a empezar en su lugar. Las listas, las fallidas y
    // las rehechas con su propia calidad no cambian
    // (docs/specs/2026-12-02-cambiar-calidad.md).
    setQuality(quality: Quality) {
      const running = runningId === null ? undefined : find(runningId);
      if (running && !running.ownQuality && running.quality !== quality) {
        controllers.get(running.id)?.abort();
        running.status = nextStatus(running.status, 'requeue');
        running.steps = [];
        delete running.download;
        move(running, 'segment', 0);
        runningId = null;
        turn += 1;
        running.quality = quality;
      }
      for (const photo of items) {
        if (photo.ownQuality) continue;
        if (photo.status === 'queued') photo.quality = quality;
        // Una foto fallida por la calidad sigue al chip: su Reintentar usa
        // la calidad nueva (revisión final).
        if (photo.status === 'failed' && isQualityError(photo.error)) {
          photo.quality = quality;
          if (photo.error?.kind === 'out-of-memory') {
            photo.error = { ...photo.error, quality };
          }
        }
      }
      // El armado adelantado de otra calidad ya no sirve.
      releaseWarm(quality);
      // Otra calidad puede funcionar: la cola se reanuda. La foto fallida
      // conserva su error y su Reintentar.
      resume();
    },
    // "Rehacer con…": solo esa foto, al final de la cola. El fondo del lote
    // se conserva, y el resultado anterior se libera ya (memoria).
    redo(id: number, quality: Quality) {
      const photo = find(id);
      if (!photo || photo.quality === quality) return;
      const redoable =
        photo.status === 'done' ||
        (photo.status === 'failed' &&
          (photo.error?.kind === 'no-subject' ||
            photo.error?.kind === 'out-of-memory'));
      if (!redoable) return;
      photo.status = nextStatus(photo.status, 'redo');
      photo.quality = quality;
      photo.ownQuality = true;
      photo.result?.preview.close();
      photo.result = null;
      photo.composedWith = null;
      photo.composing = false;
      photo.downloaded = false;
      masks.delete(id);
      failedWith.delete(id);
      requeueAtEnd(photo);
    },
    markDownloaded(id: number) {
      const photo = find(id);
      if (photo) photo.downloaded = true;
    },
    // Hay que avisar al salir: fotos en cola o en proceso, o listas sin
    // descargar (spec de la app, "Salir de la página").
    get hasUnsaved() {
      return items.some((photo) =>
        photo.status === 'done' ? !photo.downloaded : photo.status !== 'failed',
      );
    },
  };
}

export type Batch = ReturnType<typeof createBatch>;
