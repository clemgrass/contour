import { describe, expect, it } from 'vitest';
import type { ModelFile, ModelManifest } from '../../model';
import { createModelStore, type StoreDeps } from './model-store';

// model-store con OPFS real (Chromium) y un `fetch` falso que sirve los
// trozos de un manifiesto chico armado en el test.

const hex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
const sha256 = async (bytes: Uint8Array) =>
  hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource));

async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// Bytes deterministas que gzip casi no comprime.
function noise(size: number, seed: number): Uint8Array {
  const bytes = new Uint8Array(size);
  let state = seed;
  for (let i = 0; i < size; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    bytes[i] = state >>> 24;
  }
  return bytes;
}

// Lo inverso de unshuffle16: todos los bytes bajos y después los altos.
function shuffle16(bytes: Uint8Array): Uint8Array {
  const half = bytes.length / 2;
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < half; i++) {
    out[i] = bytes[2 * i]!;
    out[half + i] = bytes[2 * i + 1]!;
  }
  return out;
}

async function fileOf(
  assembled: Uint8Array,
  chunkBytes: number,
  served: Map<string, Uint8Array>,
  encoding: ModelFile['encoding'] = 'gzip',
): Promise<ModelFile> {
  const sha = await sha256(assembled);
  const dir = sha.slice(0, 8);
  const packed = await gzip(
    encoding === 'gzip-shuffle16' ? shuffle16(assembled) : assembled,
  );
  const chunks = [];
  for (let at = 0; at < packed.length; at += chunkBytes) {
    const data = packed.slice(at, at + chunkBytes);
    const chunkSha = await sha256(data);
    const name = `${chunkSha.slice(0, 16)}.bin`;
    served.set(`/modelo/${dir}/${name}`, data);
    chunks.push({ name, sha256: chunkSha, bytes: data.length });
  }
  return {
    dir,
    sha256: sha,
    bytes: assembled.length,
    encoding,
    chunks,
  };
}

// `keep`: la respuesta a "¿Guardar la calidad?" (ADR 0023). Los tests del
// #50 que leen o escriben OPFS la ponen en `true`.
async function setup(
  options: {
    opfs?: boolean;
    keep?: boolean | null;
    // Escribir en OPFS lanza un DOMException con este nombre (#52).
    writeError?: string;
    onStorageFull?: () => void;
  } = {},
) {
  const served = new Map<string, Uint8Array>();
  const modnetBytes = noise(5000, 1);
  const graphBytes = noise(1200, 2);
  const weightsBytes = noise(3000, 3);
  const manifest = {
    files: {
      modnet: await fileOf(modnetBytes, 2048, served),
      graph512: await fileOf(graphBytes, 4096, served),
      weights: await fileOf(weightsBytes, 1024, served, 'gzip-shuffle16'),
    },
    qualities: { fast: ['modnet'], normal: ['graph512'], detail: [] },
  } as unknown as ModelManifest;

  const calls = new Map<string, number>();
  const caches: (RequestCache | undefined)[] = [];
  // Respuestas a pedido: la próxima llamada a esa URL devuelve esto.
  const overrides = new Map<string, Array<Uint8Array | 'reject'>>();
  // Una URL con compuerta responde recién cuando el test la abre.
  const gates = new Map<string, Promise<void>>();
  let online = true;
  const fakeFetch: StoreDeps['fetch'] = async (url, init) => {
    calls.set(url, (calls.get(url) ?? 0) + 1);
    caches.push(init.cache);
    await gates.get(url);
    if (init.signal.aborted) {
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    }
    const next = overrides.get(url)?.shift();
    if (next === 'reject') return Promise.reject(new TypeError('red'));
    const body = next ?? served.get(url);
    if (!body) return Promise.resolve(new Response(null, { status: 404 }));
    return Promise.resolve(new Response(body as BodyInit));
  };

  const base = await navigator.storage.getDirectory();
  const root = await base.getDirectoryHandle(`test-${crypto.randomUUID()}`, {
    create: true,
  });
  const writeError = options.writeError;
  // Carpetas donde el archivo se crea, pero escribirlo falla, como pasa con
  // OPFS lleno. Anota lo que se creó y lo que se borró.
  const created: string[] = [];
  const removed: string[] = [];
  const failing = (): FileSystemDirectoryHandle =>
    ({
      getDirectoryHandle: () => Promise.resolve(failing()),
      getFileHandle: (name: string, init?: { create?: boolean }) => {
        if (!init?.create) {
          return Promise.reject(new DOMException('falta', 'NotFoundError'));
        }
        created.push(name);
        return Promise.resolve({
          createWritable: () =>
            Promise.resolve({
              write: () =>
                Promise.reject(new DOMException('falla', writeError)),
              close: () => Promise.resolve(),
              abort: () => Promise.resolve(),
            }),
        });
      },
      removeEntry: (name: string) => {
        removed.push(name);
        return Promise.resolve();
      },
    }) as unknown as FileSystemDirectoryHandle;
  const open = async (keep: boolean | null) => {
    const opened = createModelStore(manifest, {
      fetch: fakeFetch,
      root: () =>
        Promise.resolve(
          options.opfs === false ? null : writeError ? failing() : root,
        ),
      online: () => online,
      onStorageFull: options.onStorageFull,
    });
    await opened.setKeep(keep);
    return opened;
  };
  const store = await open(options.keep === undefined ? true : options.keep);
  const modnet = manifest.files.modnet;
  const urlOf = (index: number) =>
    `/modelo/${modnet.dir}/${modnet.chunks[index]!.name}`;
  return {
    store,
    root,
    manifest,
    modnet,
    modnetBytes,
    weightsBytes,
    // Otra visita: un store nuevo, sin memoria, sobre el mismo OPFS.
    reopen: (keep: boolean | null = true) => open(keep),
    calls,
    caches,
    overrides,
    gates,
    urlOf,
    goOffline: () => (online = false),
    created,
    removed,
  };
}

const run = (store: ReturnType<typeof createModelStore>, bytes?: number[]) =>
  store.load('modnet', (n) => bytes?.push(n), new AbortController().signal);

async function storedNames(root: FileSystemDirectoryHandle, dir: string) {
  const models = await root.getDirectoryHandle('modelo');
  const folder = await models.getDirectoryHandle(dir);
  const names: string[] = [];
  for await (const name of (
    folder as unknown as { keys(): AsyncIterable<string> }
  ).keys()) {
    names.push(name);
  }
  return names.sort();
}

describe('model store', () => {
  it('downloads, verifies and assembles a file', async () => {
    const { store, modnet, modnetBytes } = await setup();
    expect(modnet.chunks).toHaveLength(3);
    const bytes: number[] = [];
    const result = await run(store, bytes);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual(modnetBytes);
    const total = modnet.chunks.reduce((sum, chunk) => sum + chunk.bytes, 0);
    expect(bytes.reduce((sum, n) => sum + n, 0)).toBe(total);
  });

  it('stores the chunks and reads them back without fetching', async () => {
    const { store, root, modnet, calls, reopen } = await setup();
    await run(store);
    expect(await storedNames(root, modnet.dir)).toEqual(
      modnet.chunks.map((chunk) => chunk.name).sort(),
    );
    expect(await store.stored()).toEqual(['modnet']);
    calls.clear();
    const again = await run(await reopen());
    expect(again.ok).toBe(true);
    expect(calls.size).toBe(0);
  });

  it('retries a damaged chunk once', async () => {
    const { store, calls, overrides, urlOf } = await setup();
    overrides.set(urlOf(1), [noise(2048, 9)]);
    const result = await run(store);
    expect(result.ok).toBe(true);
    expect(calls.get(urlOf(1))).toBe(2);
  });

  it('fails with integrity-failed when a chunk is damaged twice', async () => {
    const { store, root, modnet, overrides, urlOf } = await setup();
    overrides.set(urlOf(1), [noise(2048, 9), noise(2048, 10)]);
    const result = await run(store);
    expect(result).toEqual({ ok: false, error: { kind: 'integrity-failed' } });
    expect(await storedNames(root, modnet.dir)).not.toContain(
      modnet.chunks[1]!.name,
    );
  });

  it('refetches only the damaged chunk from OPFS', async () => {
    const { store, root, modnet, calls, urlOf, reopen } = await setup();
    await run(store);
    const folder = await (
      await root.getDirectoryHandle('modelo')
    ).getDirectoryHandle(modnet.dir);
    const handle = await folder.getFileHandle(modnet.chunks[2]!.name);
    const writable = await handle.createWritable();
    await writable.write(new Uint8Array([1, 2, 3]));
    await writable.close();
    calls.clear();
    const result = await run(await reopen());
    expect(result.ok).toBe(true);
    expect([...calls.keys()]).toEqual([urlOf(2)]);
  });

  it('fails with download-failed when fetch rejects', async () => {
    const { store, overrides, urlOf } = await setup();
    overrides.set(urlOf(0), ['reject']);
    expect(await run(store)).toEqual({
      ok: false,
      error: { kind: 'download-failed' },
    });
  });

  it('fails with offline when the browser is offline', async () => {
    const { store, overrides, urlOf, goOffline } = await setup();
    goOffline();
    overrides.set(urlOf(0), ['reject']);
    expect(await run(store)).toEqual({
      ok: false,
      error: { kind: 'offline' },
    });
  });

  it('works from memory without OPFS', async () => {
    const { store, modnetBytes } = await setup({ opfs: false });
    const result = await run(store);
    expect(result).toEqual({ ok: true, value: modnetBytes });
    expect(await store.stored()).toEqual([]);
  });

  it('aborts', async () => {
    const { store } = await setup();
    const controller = new AbortController();
    controller.abort();
    expect(await store.load('modnet', () => {}, controller.signal)).toEqual({
      ok: false,
      error: { kind: 'aborted' },
    });
  });

  it('prune removes stale dirs and clear removes everything', async () => {
    const { store, root, modnet } = await setup();
    await run(store);
    const models = await root.getDirectoryHandle('modelo');
    await models.getDirectoryHandle('0badc0de', { create: true });
    await store.prune();
    const left: string[] = [];
    for await (const name of (
      models as unknown as { keys(): AsyncIterable<string> }
    ).keys()) {
      left.push(name);
    }
    expect(left).toEqual([modnet.dir]);
    await store.clear();
    expect(await store.stored()).toEqual([]);
  });

  // Revisión final: los trozos van con caché `immutable`; el reintento tiene
  // que saltarse el caché HTTP o traería los mismos bytes dañados.
  it('retries a damaged chunk bypassing the HTTP cache', async () => {
    const { store, caches, overrides, urlOf } = await setup();
    overrides.set(urlOf(0), [noise(2048, 9)]);
    const result = await run(store);
    expect(result.ok).toBe(true);
    expect(caches.slice(0, 2)).toEqual([undefined, 'reload']);
  });

  // La barra de progreso cuenta solo lo que falta bajar.
  it('counts only the chunks that are not stored yet', async () => {
    const { store, modnet, overrides, urlOf } = await setup();
    const all = modnet.chunks.reduce((sum, chunk) => sum + chunk.bytes, 0);
    expect(await store.missingBytes('modnet')).toBe(all);
    overrides.set(urlOf(2), ['reject']);
    await run(store);
    expect(await store.missingBytes('modnet')).toBe(modnet.chunks[2]!.bytes);
  });

  // --- #51: pesos fp16 y guardado a pedido (ADR 0023) ---

  it('assembles a gzip-shuffle16 file', async () => {
    const { store, weightsBytes } = await setup();
    const result = await store.load(
      'weights',
      () => {},
      new AbortController().signal,
    );
    expect(result).toEqual({ ok: true, value: weightsBytes });
  });

  it('keeps the chunks in memory for the visit', async () => {
    const { store, calls } = await setup({ keep: null });
    await run(store);
    calls.clear();
    expect((await run(store)).ok).toBe(true);
    expect(calls.size).toBe(0);
  });

  it('fetches with no-store and leaves OPFS empty until keep', async () => {
    const { store, root, caches } = await setup({ keep: null });
    expect((await run(store)).ok).toBe(true);
    expect(new Set(caches)).toEqual(new Set(['no-store']));
    await expect(root.getDirectoryHandle('modelo')).rejects.toThrow();
    expect(await store.stored()).toEqual([]);
  });

  it('writes the chunks in memory when keep turns true', async () => {
    const { store, root, modnet } = await setup({ keep: null });
    await run(store);
    await store.setKeep(true);
    expect(await storedNames(root, modnet.dir)).toEqual(
      modnet.chunks.map((chunk) => chunk.name).sort(),
    );
  });

  it('fetches with the normal cache once keep is true', async () => {
    const { store, caches } = await setup({ keep: true });
    await run(store);
    expect(new Set(caches)).toEqual(new Set([undefined]));
  });

  it('does not read OPFS without keep', async () => {
    const { store, calls, reopen } = await setup({ keep: true });
    await run(store);
    calls.clear();
    expect((await run(await reopen(null))).ok).toBe(true);
    expect(calls.size).toBeGreaterThan(0);
  });

  // Revisión de la verificación: "Guardar" mientras un trozo todavía baja.
  it('stores a chunk that arrives after keep turns true', async () => {
    const { store, root, modnet, gates, urlOf } = await setup({ keep: null });
    let open!: () => void;
    gates.set(urlOf(0), new Promise<void>((done) => (open = done)));
    const loading = run(store);
    await store.setKeep(true);
    open();
    expect((await loading).ok).toBe(true);
    expect(await storedNames(root, modnet.dir)).toEqual(
      modnet.chunks.map((chunk) => chunk.name).sort(),
    );
  });

  // Sin espacio para guardar: se avisa y se sigue desde la memoria (#52).
  it('reports storage-full when OPFS throws QuotaExceededError', async () => {
    let reported = 0;
    const { store, modnetBytes } = await setup({
      writeError: 'QuotaExceededError',
      onStorageFull: () => reported++,
    });
    expect(await run(store)).toEqual({ ok: true, value: modnetBytes });
    expect(reported).toBe(1);
  });

  // Revisión final: un archivo vacío haría creer a la próxima visita que la
  // calidad está guardada.
  it('removes the half-written file and stops storing after storage-full', async () => {
    const { store, modnet, created, removed } = await setup({
      writeError: 'QuotaExceededError',
    });
    expect(modnet.chunks.length).toBeGreaterThan(1);
    expect((await run(store)).ok).toBe(true);
    expect(created).toEqual([modnet.chunks[0]!.name]);
    expect(removed).toEqual(created);
  });

  it('ignores other OPFS write errors', async () => {
    let reported = 0;
    const { store, modnetBytes } = await setup({
      writeError: 'NotAllowedError',
      onStorageFull: () => reported++,
    });
    expect(await run(store)).toEqual({ ok: true, value: modnetBytes });
    expect(reported).toBe(0);
  });
});
