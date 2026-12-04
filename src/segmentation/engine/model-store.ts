import {
  unshuffle16,
  type ModelChunk,
  type ModelFile,
  type ModelFileId,
  type ModelManifest,
} from '../../model';
import { MODELS_DIR } from '../stored';
import type { ModelError, Result } from '../types';

// Baja, verifica, guarda y arma los archivos del modelo (ADR 0016, 0018,
// 0023; docs/specs/2026-11-30-normal-y-detalle.md). Corre en el worker del
// motor.
// - Cada trozo se verifica por SHA-256 al bajarlo y al leerlo de OPFS.
// - Un trozo dañado se baja una vez más; si vuelve a fallar,
//   `integrity-failed`.
// - Los trozos de la visita viven en memoria: cambiar de calidad o procesar
//   otra foto no vuelve a bajarlos.
// - OPFS se usa solo si la persona eligió guardar (`setKeep(true)`). Si no,
//   los trozos se piden con `no-store`, para que el navegador tampoco los
//   guarde en su caché HTTP.
// - Nunca se pide almacenamiento persistente (ADR 0018).

export interface StoreDeps {
  fetch: (
    url: string,
    init: { signal: AbortSignal; cache?: RequestCache },
  ) => Promise<Response>;
  // La carpeta donde vive `modelo/`, o null si no hay OPFS.
  root: () => Promise<FileSystemDirectoryHandle | null>;
  online: () => boolean;
  // Escribir en OPFS lanzó `QuotaExceededError` (#52). Otros errores se
  // ignoran: la calidad sigue desde la memoria.
  onStorageFull?: () => void;
}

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
  // La respuesta a "¿Guardar la calidad?": null mientras no responde.
  let keep: boolean | null = null;
  // Los trozos de la visita, ya verificados, por `carpeta/nombre`.
  const memory = new Map<string, Uint8Array>();
  const keyOf = (file: ModelFile, chunk: ModelChunk) =>
    `${file.dir}/${chunk.name}`;
  // Sin espacio, no se intenta guardar nada más en esta visita.
  let full = false;
  // Guardar es opcional: un error al escribir nunca corta la carga. Solo la
  // falta de espacio se avisa, una vez (#52). El archivo a medio crear se
  // borra: si no, la próxima visita creería que la calidad está guardada.
  async function store(
    folder: FileSystemDirectoryHandle,
    name: string,
    data: Uint8Array,
  ) {
    if (full) return;
    try {
      await writeFile(folder, name, data);
    } catch (error) {
      if (
        error instanceof DOMException &&
        error.name === 'QuotaExceededError'
      ) {
        full = true;
        await folder.removeEntry(name).catch(() => {});
        deps.onStorageFull?.();
      }
    }
  }

  async function modelsDir(create: boolean) {
    try {
      const root = await deps.root();
      return root
        ? await root.getDirectoryHandle(MODELS_DIR, { create })
        : null;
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
    const url = `/${MODELS_DIR}/${file.dir}/${chunk.name}`;
    for (let attempt = 0; attempt < 2; attempt++) {
      // Sin "Guardar", nada queda en el caché HTTP. Con "Guardar", el
      // reintento se salta el caché `immutable`, o traería los mismos bytes
      // dañados.
      const cache: RequestCache | undefined =
        keep !== true ? 'no-store' : attempt === 0 ? undefined : 'reload';
      const data = await download(url, onBytes, signal, cache);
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
    if (!file) return { ok: false, error: { kind: 'unexpected' } };
    try {
      const chunks: Uint8Array[] = [];
      for (const chunk of file.chunks) {
        if (signal.aborted) throw new LoadError('aborted');
        const key = keyOf(file, chunk);
        let data =
          memory.get(key) ??
          (keep === true
            ? await readStored(await folderOf(file, false), chunk)
            : null);
        if (!data) {
          data = await fetchChunk(file, chunk, onBytes, signal);
          // La carpeta se busca recién ahora: la persona pudo tocar
          // "Guardar" mientras el trozo bajaba. Sin espacio u OPFS roto, se
          // sigue desde la memoria.
          const folder = keep === true ? await folderOf(file, true) : null;
          if (folder) {
            await store(folder, chunk.name, data);
          }
        }
        memory.set(key, data);
        chunks.push(data);
      }
      let assembled: Uint8Array;
      try {
        const packed = await gunzip(chunks);
        assembled =
          file.encoding === 'gzip-shuffle16' ? unshuffle16(packed) : packed;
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
    // La respuesta a "¿Guardar la calidad?". Con `true`, lo que está en
    // memoria se escribe en OPFS (la persona pudo responder después de la
    // descarga).
    async setKeep(value: boolean | null): Promise<void> {
      keep = value;
      if (keep !== true) return;
      for (const [key, data] of memory) {
        const [dir, name] = key.split('/') as [string, string];
        const file = Object.values(files).find((each) => each.dir === dir);
        const folder = file ? await folderOf(file, true) : null;
        if (folder) await store(folder, name, data);
      }
    },
    // Archivos con todos sus trozos en OPFS. No verifica: eso pasa al leer.
    // Sin "Guardar" no hay nada guardado que contar.
    async stored(): Promise<ModelFileId[]> {
      if (keep !== true) return [];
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
    // Bytes que todavía hay que bajar: los trozos que no están en memoria ni
    // en OPFS. Para el total de la barra de progreso.
    async missingBytes(id: ModelFileId): Promise<number> {
      const file = files[id];
      if (!file) return 0;
      const folder = keep === true ? await folderOf(file, false) : null;
      const names = folder ? await listNames(folder).catch(() => []) : [];
      return file.chunks
        .filter(
          (chunk) =>
            !memory.has(keyOf(file, chunk)) && !names.includes(chunk.name),
        )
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
        await root?.removeEntry(MODELS_DIR, { recursive: true });
      } catch {
        // No había nada guardado.
      }
    },
  };
}

export type ModelStore = ReturnType<typeof createModelStore>;
