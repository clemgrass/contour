import { MANIFEST, type ModelFileId } from '../../model';
import type { ModelState, PrepareProgress, Quality } from '../types';
import { createModelStore } from './model-store';
import { toInputTensor, toMask } from './modnet';
import type { EngineRequest, EngineResponse } from './protocol';
import { createSingleFlight } from './single-flight';
import { installDefaultPolicy } from './trusted-default';

// Worker del motor (ADR 0005, 0015, 0016; docs/specs/2026-11-30-motor-rapido.md).
// Baja, verifica, guarda en OPFS y arma el modelo, y corre ORT. Hasta el #51
// solo hay Rápido (MODNet).

// Antes de cargar ORT: sus hilos se crean con `new Worker(url)` sin política.
installDefaultPolicy();

type Ort = typeof import('onnxruntime-web/wasm');
type Session = Awaited<ReturnType<Ort['InferenceSession']['create']>>;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<EngineRequest>) => void) | null;
  postMessage(message: EngineResponse, transfer?: Transferable[]): void;
};
const post = (message: EngineResponse, transfer: Transferable[] = []) =>
  scope.postMessage(message, transfer);

const threads = crossOriginIsolated
  ? Math.min(4, navigator.hardwareConcurrency || 1)
  : 1;

const store = createModelStore(MANIFEST, {
  fetch: (url, init) => fetch(url, init),
  root: async () => {
    try {
      return await navigator.storage.getDirectory();
    } catch {
      return null;
    }
  },
  online: () => navigator.onLine,
});

const sessions = new Map<Quality, Session>();
const controllers = new Map<number, AbortController>();
let ort: Promise<Ort> | undefined;

function loadOrt(): Promise<Ort> {
  ort ??= import('onnxruntime-web/wasm').then((module) => {
    module.env.wasm.numThreads = threads;
    return module;
  });
  return ort;
}

const filesOf = (quality: Quality): ModelFileId[] =>
  MANIFEST.qualities[quality];

async function storedQualities(): Promise<Quality[]> {
  const stored = await store.stored();
  return (Object.keys(MANIFEST.qualities) as Quality[]).filter((quality) =>
    filesOf(quality).every((id) => stored.includes(id)),
  );
}

function setState(quality: Quality, state: ModelState) {
  post({ type: 'state', quality, state });
}

const memoryError = (error: unknown) =>
  /memory|allocat/i.test(String(error)) ? 'out-of-memory' : 'unexpected';

type Done = (EngineResponse & { type: 'done' })['result'];

// Un solo armado por calidad: si se cancela y se vuelve a pedir, el nuevo
// espera a que termine el anterior en vez de armar dos sesiones a la vez.
const flights = createSingleFlight<Quality, Done>();

async function prepare(id: number, quality: Quality) {
  let result: Done;
  if (quality !== 'fast') {
    result = { ok: false, error: { kind: 'unexpected' } };
  } else if (sessions.has(quality)) {
    result = { ok: true, value: null };
  } else {
    result = await flights.join(quality, id, (signal) =>
      build(quality, signal),
    );
  }
  post({ type: 'done', id, result });
}

async function build(quality: Quality, signal: AbortSignal): Promise<Done> {
  // Lo pudo dejar listo el armado anterior, mientras este esperaba.
  if (sessions.has(quality)) return { ok: true, value: null };
  const progress = (value: PrepareProgress) => {
    for (const id of flights.ids(quality)) {
      post({ type: 'progress', id, progress: value });
    }
  };
  const wasStored = (await storedQualities()).includes(quality);
  try {
    const [file] = filesOf(quality);
    if (!file) return { ok: false, error: { kind: 'unexpected' } };
    const total = await store.missingBytes(file);
    let loaded = 0;
    setState(quality, wasStored ? 'assembling' : 'downloading');
    const bytes = await store.load(
      file,
      (n) => {
        loaded += n;
        progress({
          phase: 'download',
          loaded,
          total: Math.max(total, loaded),
        });
      },
      signal,
    );
    if (!bytes.ok) {
      const aborted = bytes.error.kind === 'aborted';
      setState(
        quality,
        aborted
          ? (await storedQualities()).includes(quality)
            ? 'stored'
            : 'absent'
          : 'failed',
      );
      return bytes;
    }
    setState(quality, 'assembling');
    progress({ phase: 'assemble' });
    const module = await loadOrt();
    const session = await module.InferenceSession.create(bytes.value, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
    if (signal.aborted) {
      await session.release();
      setState(quality, 'stored');
      return { ok: false, error: { kind: 'aborted' } };
    }
    sessions.set(quality, session);
    setState(quality, 'ready');
    return { ok: true, value: null };
  } catch (error) {
    setState(quality, 'failed');
    return {
      ok: false,
      error: { kind: memoryError(error), message: String(error) },
    };
  }
}

async function segment(id: number, quality: Quality, image: ImageBitmap) {
  const controller = new AbortController();
  controllers.set(id, controller);
  try {
    const session = sessions.get(quality);
    if (!session) {
      return post({
        type: 'done',
        id,
        result: { ok: false, error: { kind: 'unexpected' } },
      });
    }
    const { width, height } = image;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Sin contexto 2D en el worker.');
    context.drawImage(image, 0, 0);
    image.close();
    const rgba = context.getImageData(0, 0, width, height).data;
    const module = await loadOrt();
    const input = new module.Tensor(
      'float32',
      toInputTensor(rgba, width, height),
      [1, 3, height, width],
    );
    const outputs = await session.run({ input });
    const output = outputs.output;
    if (!output) throw new Error('MODNet no devolvió `output`.');
    const mask = toMask(output.data as Float32Array, width, height);
    output.dispose();
    // ORT no se puede cortar a mitad: si se abortó, el resultado se descarta.
    if (controller.signal.aborted) {
      return post({
        type: 'done',
        id,
        result: { ok: false, error: { kind: 'aborted' } },
      });
    }
    post({ type: 'done', id, result: { ok: true, value: mask } }, [
      mask.alpha.buffer,
    ]);
  } catch (error) {
    image.close();
    post({
      type: 'done',
      id,
      result: {
        ok: false,
        error: { kind: memoryError(error), message: String(error) },
      },
    });
  } finally {
    controllers.delete(id);
  }
}

async function release(quality: Quality) {
  const session = sessions.get(quality);
  if (!session) return;
  sessions.delete(quality);
  await session.release();
  setState(
    quality,
    (await storedQualities()).includes(quality) ? 'stored' : 'absent',
  );
}

async function clear(id: number) {
  for (const quality of [...sessions.keys()]) await release(quality);
  await store.clear();
  for (const quality of Object.keys(MANIFEST.qualities) as Quality[]) {
    setState(quality, 'absent');
  }
  post({ type: 'done', id, result: { ok: true, value: null } });
}

scope.onmessage = ({ data }) => {
  if (data.type === 'prepare') void prepare(data.id, data.quality);
  else if (data.type === 'segment')
    void segment(data.id, data.quality, data.image);
  else if (data.type === 'abort') {
    controllers.get(data.id)?.abort();
    flights.leave(data.id);
  } else if (data.type === 'release') void release(data.quality);
  else void clear(data.id);
};

// Al iniciar: borra versiones viejas del modelo y avisa qué está guardado.
void (async () => {
  await store.prune().catch(() => {});
  post({
    type: 'hello',
    stored: await storedQualities().catch(() => []),
    threads,
    isolated: crossOriginIsolated,
  });
})();
