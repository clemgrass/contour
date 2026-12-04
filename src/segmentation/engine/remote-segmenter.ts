import { trustedWorkerUrl } from '../../image';
import {
  QUALITIES,
  type Mask,
  type ModelError,
  type ModelState,
  type PrepareProgress,
  type Quality,
  type Result,
  type SegmentError,
  type Segmenter,
} from '../types';
import engineUrl from './engine.worker.ts?worker&url';
import { BIREFNET_SIZE } from './birefnet';
import { modnetInputSize } from './modnet';
import type { EngineRequest, EngineResponse } from './protocol';

// El Segmenter del hilo principal (docs/specs/2026-11-30-motor-rapido.md).
// Todo el trabajo pesado está en el worker del motor; aquí solo se pasan
// mensajes y se lleva una copia del estado de cada calidad, para que
// `status()` sea síncrono.

type Done = Result<Mask | null, ModelError | SegmentError>;

interface Preparing {
  result: Promise<Done>;
  listeners: Set<(progress: PrepareProgress) => void>;
  controller: AbortController;
  // Cuántos llamados esperan este prepare.
  waiting: number;
}

interface Pending {
  resolve: (result: Done) => void;
  onProgress?: (progress: PrepareProgress) => void;
}

const ABORTED = { ok: false, error: { kind: 'aborted' } } as const;
const UNEXPECTED = { ok: false, error: { kind: 'unexpected' } } as const;
// El tamaño en que entra la foto: MODNet con su proporción, BiRefNet
// cuadrada (informe del modelo, "Preprocesamiento").
export function inputSize(
  quality: Quality,
  width: number,
  height: number,
): { width: number; height: number } {
  if (quality === 'fast') return modnetInputSize(width, height);
  const size = BIREFNET_SIZE[quality];
  return { width: size, height: size };
}

const defaultWorker = () =>
  new Worker(trustedWorkerUrl(engineUrl), { type: 'module' });

export async function createRemoteSegmenter(options: {
  // La respuesta guardada a "¿Guardar la calidad?" (ADR 0023).
  keep: boolean | null;
  makeWorker?: () => Worker;
  // No hubo espacio para guardar la calidad (#52).
  onStorageFull?: () => void;
}): Promise<Segmenter & { threads: number; isolated: boolean }> {
  const makeWorker = options.makeWorker ?? defaultWorker;
  let keep = options.keep;
  const states = new Map<Quality, ModelState>();
  const pending = new Map<number, Pending>();
  // Un prepare por calidad a la vez: los demás se suman a ese.
  const preparing = new Map<Quality, Preparing>();
  let next = 0;
  let info = { threads: 1, isolated: false };
  let current: { worker: Worker; ready: Promise<void> } | null = null;
  // Las inferencias que el worker todavía corre, aunque se hayan abortado:
  // ORT no se corta a mitad. El worker responde `done` a cada una (#77).
  const running = new Set<number>();
  let idleWaiters: (() => void)[] = [];
  function finished(id: number | null) {
    if (id === null) running.clear();
    else running.delete(id);
    if (running.size > 0) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    waiters.forEach((resolve) => resolve());
  }

  function settle(id: number, result: Done) {
    const entry = pending.get(id);
    pending.delete(id);
    entry?.resolve(result);
  }

  // Si el worker se cae, todo lo pendiente falla y el próximo uso crea otro.
  // Cierra el worker sin tocar lo pendiente: el próximo uso crea otro.
  function reset() {
    current?.worker.terminate();
    current = null;
    states.clear();
    finished(null);
  }

  function crash() {
    current?.worker.terminate();
    current = null;
    preparing.clear();
    states.clear();
    for (const id of [...pending.keys()]) settle(id, UNEXPECTED);
    finished(null);
  }

  function start(): Promise<void> {
    if (current) return current.ready;
    const worker = makeWorker();
    let hello: () => void = () => {};
    const ready = new Promise<void>((resolve) => (hello = resolve));
    worker.onmessage = ({ data }: MessageEvent<EngineResponse>) => {
      if (data.type === 'hello') {
        info = { threads: data.threads, isolated: data.isolated };
        for (const quality of data.stored) states.set(quality, 'stored');
        hello();
      } else if (data.type === 'state') {
        states.set(data.quality, data.state);
      } else if (data.type === 'progress') {
        pending.get(data.id)?.onProgress?.(data.progress);
      } else if (data.type === 'storage-full') {
        options.onStorageFull?.();
      } else {
        settle(data.id, data.result);
        finished(data.id);
      }
    };
    worker.onerror = (event) => {
      event.preventDefault();
      crash();
      hello();
    };
    worker.onmessageerror = () => crash();
    current = { worker, ready };
    // Lo primero que recibe el worker; también uno nuevo tras una caída.
    send({ type: 'init', keep });
    return ready;
  }

  // Devuelve false si no hay worker (no cargó o se cayó).
  function send(
    message: EngineRequest,
    transfer: Transferable[] = [],
  ): boolean {
    if (!current) return false;
    current.worker.postMessage(message, transfer);
    return true;
  }

  // Un pedido con id. Si `signal` se aborta, resuelve `aborted` de inmediato
  // y avisa al worker; un resultado tardío se ignora.
  function request(
    build: (id: number) => [EngineRequest, Transferable[]],
    signal: AbortSignal,
    onProgress?: (progress: PrepareProgress) => void,
  ): { id: number; result: Promise<Done> } {
    const id = next++;
    const result = new Promise<Done>((resolve) => {
      pending.set(id, { resolve, onProgress });
      const [message, transfer] = build(id);
      // Sin worker, nadie respondería: falla en vez de quedar colgado.
      if (!send(message, transfer)) settle(id, UNEXPECTED);
    });
    signal.addEventListener(
      'abort',
      () => {
        if (!pending.has(id)) return;
        settle(id, ABORTED);
        send({ type: 'abort', id });
      },
      { once: true },
    );
    return { id, result };
  }

  await start();

  return {
    get threads() {
      return info.threads;
    },
    get isolated() {
      return info.isolated;
    },
    status: (quality) => states.get(quality) ?? 'absent',

    async prepare(quality, onProgress, signal) {
      if (signal.aborted) return ABORTED;
      await start();
      if (states.get(quality) === 'ready')
        return { ok: true, value: undefined };
      let shared = preparing.get(quality);
      if (!shared) {
        const controller = new AbortController();
        const listeners = new Set<(progress: PrepareProgress) => void>();
        const started = request(
          (id) => [{ type: 'prepare', id, quality }, []],
          controller.signal,
          (progress) => listeners.forEach((listener) => listener(progress)),
        );
        const entry: Preparing = {
          result: started.result,
          listeners,
          controller,
          waiting: 0,
        };
        void started.result.finally(() => {
          if (preparing.get(quality) === entry) preparing.delete(quality);
        });
        preparing.set(quality, entry);
        shared = entry;
      }
      const entry = shared;
      entry.listeners.add(onProgress);
      entry.waiting++;
      const result = await new Promise<Done>((resolve) => {
        void entry.result.then(resolve);
        signal.addEventListener(
          'abort',
          () => {
            resolve(ABORTED);
            // Si nadie más espera, la descarga se corta en el worker.
            if (--entry.waiting === 0) entry.controller.abort();
          },
          { once: true },
        );
      });
      entry.listeners.delete(onProgress);
      if (result.ok) return { ok: true, value: undefined };
      // Si ORT no pudo iniciar, el worker puede quedar inservible: el próximo
      // intento usa uno nuevo. Los errores de red y de integridad no lo tocan.
      if (
        (result.error.kind === 'unexpected' ||
          result.error.kind === 'out-of-memory') &&
        preparing.size === 0
      ) {
        reset();
      }
      return { ok: false, error: result.error as ModelError };
    },

    async segment(image, quality, signal) {
      if (signal.aborted) return ABORTED;
      await start();
      // La foto se achica aquí, fuera del hilo principal según el navegador;
      // al worker solo viaja la copia chica.
      const size = inputSize(quality, image.width, image.height);
      const small = await createImageBitmap(image, {
        resizeWidth: size.width,
        resizeHeight: size.height,
        resizeQuality: 'high',
      });
      if (signal.aborted) {
        small.close();
        return ABORTED;
      }
      const { id, result } = request(
        (id) => [{ type: 'segment', id, quality, image: small }, [small]],
        signal,
      );
      // Sin worker, `request` ya falló: no queda nada corriendo.
      if (current) running.add(id);
      const done = await result;
      if (!done.ok) return done as Result<Mask, SegmentError>;
      return done.value ? { ok: true, value: done.value } : UNEXPECTED;
    },

    idle() {
      if (running.size === 0) return Promise.resolve();
      return new Promise<void>((resolve) => idleWaiters.push(resolve));
    },

    keepStored(value) {
      keep = value;
      send({ type: 'keep', keep: value });
    },

    release(quality) {
      send({ type: 'release', quality });
    },

    async clearStored() {
      await start();
      await request(
        (id) => [{ type: 'clear', id }, []],
        new AbortController().signal,
      ).result;
      for (const quality of QUALITIES) states.set(quality, 'absent');
    },
  };
}
