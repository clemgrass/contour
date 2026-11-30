import type { Background, MaskData } from './compose';
import type { ComposeRequest, ComposeResponse } from './compose-protocol';
import type { Result } from './read-photo';
import workerUrl from './compose.worker.ts?worker&url';
import { trustedWorkerUrl } from './worker-url';

// API del hilo principal para componer en el worker. Un worker por composer;
// cada pedido lleva su id y su promesa.

export interface Composed {
  png: Blob;
  preview: ImageBitmap;
  width: number;
  height: number;
  // CRC-32 del PNG, calculado en el worker.
  crc: number;
}

export interface Composer {
  compose(
    file: File,
    mask: MaskData,
    background: Background,
    previewMax: number,
  ): Promise<Result<Composed, { kind: 'unexpected' }>>;
  dispose(): void;
}

const UNEXPECTED = { ok: false, error: { kind: 'unexpected' } } as const;

export function createComposer(): Composer {
  const worker = new Worker(trustedWorkerUrl(workerUrl), { type: 'module' });
  const pending = new Map<
    number,
    (result: Result<Composed, { kind: 'unexpected' }>) => void
  >();
  let next = 0;

  worker.onmessage = ({ data }: MessageEvent<ComposeResponse>) => {
    const resolve = pending.get(data.id);
    pending.delete(data.id);
    if (!resolve) {
      // Nadie lo espera (se descartó): se libera.
      if (data.ok) data.preview.close();
      return;
    }
    resolve(
      data.ok
        ? {
            ok: true,
            value: {
              png: data.png,
              preview: data.preview,
              width: data.width,
              height: data.height,
              crc: data.crc,
            },
          }
        : UNEXPECTED,
    );
  };
  // Un error que el worker no atrapó, o un mensaje que no se pudo leer:
  // todos los pedidos fallan y nadie se queda esperando.
  const failAll = () => {
    for (const resolve of pending.values()) resolve(UNEXPECTED);
    pending.clear();
  };
  worker.onerror = failAll;
  worker.onmessageerror = failAll;

  return {
    compose(file, mask, background, previewMax) {
      const id = next++;
      return new Promise((resolve) => {
        pending.set(id, resolve);
        // Copias planas: el estado de Svelte entrega Proxies, y postMessage
        // no los puede clonar (DataCloneError).
        const request: ComposeRequest = {
          id,
          file,
          mask: { width: mask.width, height: mask.height, alpha: mask.alpha },
          background:
            background.kind === 'color'
              ? { kind: 'color', color: background.color }
              : { kind: 'transparent' },
          previewMax,
        };
        try {
          worker.postMessage(request);
        } catch {
          pending.delete(id);
          resolve(UNEXPECTED);
        }
      });
    },
    dispose() {
      worker.terminate();
      for (const resolve of pending.values()) resolve(UNEXPECTED);
      pending.clear();
    },
  };
}
