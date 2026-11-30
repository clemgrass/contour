import type { SaverDeps } from './save.svelte';

// Guardar una sola foto (decisión del usuario, 2026-11-30). Donde se puede
// compartir (celular, mismo criterio que "Guardar todo"), abre el menú de
// compartir y la persona elige dónde guardarla. Si no, la descarga.
// - Cerrar el menú (`AbortError`) no hace nada.
// - Si compartir falla por otra razón, no descarga sola: la interfaz ofrece
//   "Descargar PNG".

export type SaveOneDeps = Pick<SaverDeps, 'canShare' | 'share' | 'download'>;
export type SaveOneResult = 'saved' | 'aborted' | 'share-failed';

export async function saveOne(
  png: Blob,
  name: string,
  deps: SaveOneDeps,
): Promise<SaveOneResult> {
  if (!deps.canShare()) {
    deps.download(png, name);
    return 'saved';
  }
  try {
    await deps.share([new File([png], name, { type: 'image/png' })]);
    return 'saved';
  } catch (cause) {
    return cause instanceof DOMException && cause.name === 'AbortError'
      ? 'aborted'
      : 'share-failed';
  }
}
