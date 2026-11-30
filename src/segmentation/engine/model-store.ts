import type {
  ModelChunk,
  ModelFile,
  ModelFileId,
  ModelManifest,
} from '../../model';
import type { ModelError, Result } from '../types';

// Baja, verifica, guarda y arma los archivos del modelo (ADR 0016, 0018;
// docs/specs/2026-11-30-motor-rapido.md). Corre en el worker del motor.
// - Cada trozo se verifica por SHA-256 al bajarlo y al leerlo de OPFS.
// - Un trozo dañado se baja una vez más; si vuelve a fallar,
//   `integrity-failed`.
// - OPFS es un caché: si falta o se llena, el modelo se usa desde la memoria.
// - Nunca se pide almacenamiento persistente (ADR 0018).

export interface StoreDeps {
  fetch: (
    url: string,
    init: { signal: AbortSignal; cache?: RequestCache },
  ) => Promise<Response>;
  // La carpeta donde vive `modelo/`, o null si no hay OPFS.
  root: () => Promise<FileSystemDirectoryHandle | null>;
  online: () => boolean;
}

const MODELS = 'modelo';

class LoadError extends Error {
  constructor(readonly kind: ModelError['kind']) {
    super(kind);
  }
}

const hex = (buffer: ArrayBuffer) =>
  Array.from(new Uint8Array(buffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

async function sha256(bytes: Uint8Array): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
}

const matches = async (data: Uint8Array, chunk: ModelChunk) =>
  data.length === chunk.bytes && (await sha256(data)) === chunk.sha256;

// Escribe un archivo en OPFS. `createWritable` no está en todos los
// navegadores dentro de un worker; ahí se usa el acceso síncrono.
async function writeFile(
  folder: FileSystemDirectoryHandle,
  name: string,
  data: Uint8Array,
): Promise<void> {
  const handle = await folder.getFileHandle(name, { create: true });
  if ('createWritable' in handle) {
    const writable = await handle.createWritable();
    await writable.write(data as FileSystemWriteChunkType);
    await writable.close();
    return;
  }
  const sync = await (
    handle as unknown as {
      createSyncAccessHandle(): Promise<{
        truncate(size: number): void;
        write(data: Uint8Array, options: { at: number }): number;
        flush(): void;
        close(): void;
      }>;
    }
  ).createSyncAccessHandle();
  try {
    sync.truncate(0);
    sync.write(data, { at: 0 });
    sync.flush();
  } finally {
    sync.close();
  }
}

async function listNames(folder: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = [];
  for await (const name of (
    folder as unknown as { keys(): AsyncIterable<string> }
  ).keys()) {
    names.push(name);
  }
  return names;
}

async function gunzip(chunks: Uint8Array[]): Promise<Uint8Array> {
  const stream = new Blob(chunks as BlobPart[])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export function createModelStore(manifest: ModelManifest, deps: StoreDeps) {
  const files = manifest.files as Partial<Record<ModelFileId, ModelFile>>;

  async function modelsDir(create: boolean) {
    try {
      const root = await deps.root();
      return root ? await root.getDirectoryHandle(MODELS, { create }) : null;
    } catch {
      return null;
    }
  }

  async function folderOf(file: ModelFile, create: boolean) {
    const models = await modelsDir(create);
    try {
      return models
        ? await models.getDirectoryHandle(file.dir, { create })
        : null;
    } catch {
      return null;
    }
  }

  async function readStored(
    folder: FileSystemDirectoryHandle | null,
    chunk: ModelChunk,
  ): Promise<Uint8Array | null> {
    if (!folder) return null;
    try {
      const handle = await folder.getFileHandle(chunk.name);
      const data = new Uint8Array(await (await handle.getFile()).arrayBuffer());
      if (await matches(data, chunk)) return data;
      // Dañado o a medio escribir: se borra y se baja otra vez.
      await folder.removeEntry(chunk.name).catch(() => {});
      return null;
    } catch {
      return null;
    }
  }

  async function download(
    url: string,
    onBytes: (bytes: number) => void,
    signal: AbortSignal,
    cache?: RequestCache,
  ): Promise<Uint8Array> {
    let response: Response;
    try {
      response = await deps.fetch(url, cache ? { signal, cache } : { signal });
    } catch {
      if (signal.aborted) throw new LoadError('aborted');
      throw new LoadError(deps.online() ? 'download-failed' : 'offline');
    }
    if (!response.ok || !response.body) throw new LoadError('download-failed');
    const parts: Uint8Array[] = [];
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        onBytes(value.length);
      }
    } catch {
      if (signal.aborted) throw new LoadError('aborted');
      throw new LoadError(deps.online() ? 'download-failed' : 'offline');
    }
    const data = new Uint8Array(
      parts.reduce((sum, part) => sum + part.length, 0),
    );
    let at = 0;
    for (const part of parts) {
      data.set(part, at);
      at += part.length;
    }
    return data;
  }

  async function fetchChunk(
    file: ModelFile,
    chunk: ModelChunk,
    onBytes: (bytes: number) => void,
    signal: AbortSignal,
  ): Promise<Uint8Array> {
    const url = `/${MODELS}/${file.dir}/${chunk.name}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      // `/modelo/*` va con caché `immutable`: el reintento se lo salta, o
      // traería los mismos bytes dañados.
      const data = await download(
        url,
        onBytes,
        signal,
        attempt === 0 ? undefined : 'reload',
      );
      if (await matches(data, chunk)) return data;
    }
    throw new LoadError('integrity-failed');
  }

  async function load(
    id: ModelFileId,
    onBytes: (bytes: number) => void,
    signal: AbortSignal,
  ): Promise<Result<Uint8Array, ModelError>> {
    const file = files[id];
    // El rearmado de los pesos fp16 (gzip-shuffle16) llega en el #51.
    if (!file || file.encoding !== 'gzip') {
      return { ok: false, error: { kind: 'unexpected' } };
    }
    try {
      const folder = await folderOf(file, true);
      const chunks: Uint8Array[] = [];
      for (const chunk of file.chunks) {
        if (signal.aborted) throw new LoadError('aborted');
        let data = await readStored(folder, chunk);
        if (!data) {
          data = await fetchChunk(file, chunk, onBytes, signal);
          // Sin espacio u OPFS roto: se sigue desde la memoria.
          if (folder) await writeFile(folder, chunk.name, data).catch(() => {});
        }
        chunks.push(data);
      }
      let assembled: Uint8Array;
      try {
        assembled = await gunzip(chunks);
      } catch {
        throw new LoadError('integrity-failed');
      }
      if (
        assembled.length !== file.bytes ||
        (await sha256(assembled)) !== file.sha256
      ) {
        throw new LoadError('integrity-failed');
      }
      return { ok: true, value: assembled };
    } catch (error) {
      if (signal.aborted) return { ok: false, error: { kind: 'aborted' } };
      const kind = error instanceof LoadError ? error.kind : 'unexpected';
      return { ok: false, error: { kind } };
    }
  }

  return {
    // Archivos con todos sus trozos en OPFS. No verifica: eso pasa al leer.
    async stored(): Promise<ModelFileId[]> {
      const models = await modelsDir(false);
      if (!models) return [];
      const result: ModelFileId[] = [];
      for (const [id, file] of Object.entries(files) as [
        ModelFileId,
        ModelFile,
      ][]) {
        try {
          const folder = await models.getDirectoryHandle(file.dir);
          const names = await listNames(folder);
          if (file.chunks.every((chunk) => names.includes(chunk.name))) {
            result.push(id);
          }
        } catch {
          // La carpeta no existe: no está guardado.
        }
      }
      return result;
    },
    load,
    // Bytes que todavía hay que bajar: los trozos que no están en OPFS. Para
    // el total de la barra de progreso.
    async missingBytes(id: ModelFileId): Promise<number> {
      const file = files[id];
      if (!file) return 0;
      const folder = await folderOf(file, false);
      const names = folder ? await listNames(folder).catch(() => []) : [];
      return file.chunks
        .filter((chunk) => !names.includes(chunk.name))
        .reduce((sum, chunk) => sum + chunk.bytes, 0);
    },
    // Borra las carpetas de versiones del modelo que ya no están en el
    // manifiesto (ADR 0016).
    async prune(): Promise<void> {
      const models = await modelsDir(false);
      if (!models) return;
      const dirs = new Set(Object.values(files).map((file) => file.dir));
      for (const name of await listNames(models)) {
        if (!dirs.has(name)) {
          await models.removeEntry(name, { recursive: true }).catch(() => {});
        }
      }
    },
    async clear(): Promise<void> {
      try {
        const root = await deps.root();
        await root?.removeEntry(MODELS, { recursive: true });
      } catch {
        // No había nada guardado.
      }
    },
  };
}

export type ModelStore = ReturnType<typeof createModelStore>;
