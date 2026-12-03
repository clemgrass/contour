import { fp16ToFp32, MANIFEST, type ModelFileId } from '../../model';
import type { Mask, ModelState, PrepareProgress, Quality } from '../types';
import { BIREFNET_SIZE, logitsToMask, toBirefnetTensor } from './birefnet';
import { isEmptyMask } from './coverage';
import { createModelStore } from './model-store';
import { toInputTensor, toMask } from './modnet';
import type { EngineRequest, EngineResponse } from './protocol';
import { createSingleFlight } from './single-flight';
import { installDefaultPolicy } from './trusted-default';

// Worker del motor (ADR 0005, 0014, 0015, 0016, 0023, 0024;
// docs/specs/2026-11-30-motor-rapido.md y 2026-11-30-normal-y-detalle.md).
// Baja, verifica y arma el modelo, lo guarda en OPFS solo si la persona lo
// pidió, y corre ORT. Rápido es MODNet; Normal y Máximo detalle son
// BiRefNet_lite a 512 y 1024, con los mismos pesos. Una sola sesión a la vez.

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
  onStorageFull: () => post({ type: 'storage-full' }),
});

// Una sola sesión en memoria, de cualquier calidad (ADR 0014).
let current: { quality: Quality; session: Session } | null = null;
const sessionOf = (quality: Quality) =>
  current?.quality === quality ? current.session : null;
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
  if (sessionOf(quality)) {
    result = { ok: true, value: null };
  } else {
    result = await flights.join(quality, id, (signal) =>
      build(quality, signal),
    );
  }
  post({ type: 'done', id, result });
}

// Pesos de BiRefNet: el grafo los pide como `pesos.bin`, en fp32.
const WEIGHTS_PATH = 'pesos.bin';

async function build(quality: Quality, signal: AbortSignal): Promise<Done> {
  // Lo pudo dejar listo el armado anterior, mientras este esperaba.
  if (sessionOf(quality)) return { ok: true, value: null };
  const progress = (value: PrepareProgress) => {
    for (const id of flights.ids(quality)) {
      post({ type: 'progress', id, progress: value });
    }
  };
  const files = filesOf(quality);
  const wasStored = (await storedQualities()).includes(quality);
  try {
    let total = 0;
    for (const file of files) total += await store.missingBytes(file);
    let loaded = 0;
    setState(quality, total === 0 ? 'assembling' : 'downloading');
    const bytes = new Map<ModelFileId, Uint8Array>();
    for (const file of files) {
      const result = await store.load(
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
      if (!result.ok) {
        const aborted = result.error.kind === 'aborted';
        setState(
          quality,
          aborted ? (wasStored ? 'stored' : 'absent') : 'failed',
        );
        return result;
      }
      bytes.set(file, result.value);
    }
    setState(quality, 'assembling');
    progress({ phase: 'assemble' });
    // Antes de crear otra, se suelta la sesión que haya (ADR 0014).
    await releaseCurrent();
    const module = await loadOrt();
    const options = {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all' as const,
    };
    let session: Session;
    if (quality === 'fast') {
      session = await module.InferenceSession.create(
        bytes.get('modnet')!,
        options,
      );
    } else {
      const graph = bytes.get(quality === 'normal' ? 'graph512' : 'graph1024')!;
      // Los pesos fp16 (89 MB) se sueltan antes de convertir, y la copia
      // fp32 (178 MB) vive solo mientras se crea la sesión.
      const half = bytes.get('weights')!;
      bytes.delete('weights');
      const weights = fp16ToFp32(half);
      session = await module.InferenceSession.create(graph, {
        ...options,
        externalData: [
          { path: WEIGHTS_PATH, data: new Uint8Array(weights.buffer) },
        ],
      });
    }
    bytes.clear();
    if (signal.aborted) {
      await session.release();
      setState(quality, wasStored ? 'stored' : 'absent');
      return { ok: false, error: { kind: 'aborted' } };
    }
    current = { quality, session };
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

// La máscara de la foto, ya del tamaño de entrada del modelo.
async function infer(
  quality: Quality,
  session: Session,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<Mask> {
  const module = await loadOrt();
  if (quality === 'fast') {
    const input = new module.Tensor(
      'float32',
      toInputTensor(rgba, width, height),
      [1, 3, height, width],
    );
    const { output } = await session.run({ input });
    if (!output) throw new Error('MODNet no devolvió `output`.');
    const mask = toMask(output.data as Float32Array, width, height);
    output.dispose();
    return mask;
  }
  const size = BIREFNET_SIZE[quality];
  if (width !== size || height !== size) {
    throw new Error(
      `BiRefNet espera ${size}×${size} y llegó ${width}×${height}.`,
    );
  }
  const input = new module.Tensor('float32', toBirefnetTensor(rgba, size), [
    1,
    3,
    size,
    size,
  ]);
  const outputs = await session.run({ input_image: input });
  const output = outputs.output_image;
  if (!output) throw new Error('BiRefNet no devolvió `output_image`.');
  const mask = logitsToMask(output.data as Float32Array, size);
  output.dispose();
  return mask;
}

async function segment(id: number, quality: Quality, image: ImageBitmap) {
  const controller = new AbortController();
  controllers.set(id, controller);
  try {
    const session = sessionOf(quality);
    if (!session) {
      image.close();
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
    const mask = await infer(quality, session, rgba, width, height);
    // ORT no se puede cortar a mitad: si se abortó, el resultado se descarta.
    if (controller.signal.aborted) {
      return post({
        type: 'done',
        id,
        result: { ok: false, error: { kind: 'aborted' } },
      });
    }
    // Sin sujeto claro: se sugiere otra calidad (ADR 0024).
    if (isEmptyMask(mask)) {
      return post({
        type: 'done',
        id,
        result: { ok: false, error: { kind: 'no-subject' } },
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

async function releaseCurrent() {
  if (!current) return;
  const { quality, session } = current;
  current = null;
  await session.release();
  setState(
    quality,
    (await storedQualities()).includes(quality) ? 'stored' : 'absent',
  );
}

async function release(quality: Quality) {
  if (current?.quality === quality) await releaseCurrent();
}

async function clear(id: number) {
  await releaseCurrent();
  await store.clear();
  for (const quality of Object.keys(MANIFEST.qualities) as Quality[]) {
    setState(quality, 'absent');
  }
  post({ type: 'done', id, result: { ok: true, value: null } });
}

// "¿Guardar la calidad?" (ADR 0023). Sin "Guardar", lo que quedó en OPFS
// (del #50, cuando se guardaba sin preguntar) se borra.
async function init(keep: boolean | null) {
  await store.setKeep(keep);
  if (keep === true) await store.prune().catch(() => {});
  else await store.clear();
  post({
    type: 'hello',
    stored: await storedQualities().catch(() => []),
    threads,
    isolated: crossOriginIsolated,
  });
}

async function setKeep(keep: boolean) {
  await store.setKeep(keep);
  for (const quality of await storedQualities()) {
    // La que está en memoria o armándose ya tiene su estado.
    const busy =
      current?.quality === quality || flights.ids(quality).length > 0;
    if (!busy) setState(quality, 'stored');
  }
}

scope.onmessage = ({ data }) => {
  if (data.type === 'init') void init(data.keep);
  else if (data.type === 'keep') void setKeep(data.keep);
  else if (data.type === 'prepare') void prepare(data.id, data.quality);
  else if (data.type === 'segment')
    void segment(data.id, data.quality, data.image);
  else if (data.type === 'abort') {
    controllers.get(data.id)?.abort();
    flights.leave(data.id);
  } else if (data.type === 'release') void release(data.quality);
  else void clear(data.id);
};
