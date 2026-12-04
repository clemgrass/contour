// API pública de la zona segmentation (ADR 0005): la interfaz solo importa
// desde aquí.
export type {
  Mask,
  ModelError,
  ModelState,
  PrepareProgress,
  Quality,
  Result,
  SegmentError,
  Segmenter,
} from './types';
export { QUALITIES } from './types';
// Lo guardado del modelo, sin cargar el motor (#76).
export { clearStoredModels, hasStoredModels } from './stored';
import { MANIFEST } from '../model';
import type { Quality } from './types';

// Lo que baja una calidad, en bytes, según el manifiesto: para la pregunta
// de guardar (ADR 0023).
export function downloadBytes(quality: Quality): number {
  return MANIFEST.qualities[quality]
    .flatMap((id) => MANIFEST.files[id].chunks)
    .reduce((sum, chunk) => sum + chunk.bytes, 0);
}

// El motor de quitar fondos. En el build de pruebas es FakeSegmenter; en
// producción, el worker del motor con ORT (#50). Los dos se cargan con
// import() al primer uso: nunca entran al bundle inicial (ADR 0011).
// `keep` es la respuesta guardada a "¿Guardar la calidad?" (ADR 0023).
// `onStorageFull` avisa que no hubo espacio para guardarla (#52).
export async function loadSegmenter(
  options: { keep: boolean | null; onStorageFull?: () => void } = {
    keep: null,
  },
): Promise<import('./types').Segmenter | null> {
  if (import.meta.env.MODE === 'e2e') {
    const { createFakeSegmenter, readFakeOptions } =
      await import('./fake/fake-segmenter');
    const fake = readFakeOptions(location.search);
    // Lento, como el import() del motor real: deja ver "Abriendo la foto…".
    if (fake.slowOpen) {
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    return createFakeSegmenter({
      ...fake,
      keep: options.keep,
      onStorageFull: options.onStorageFull,
    });
  }
  const { createRemoteSegmenter } = await import('./engine/remote-segmenter');
  return createRemoteSegmenter({
    keep: options.keep,
    onStorageFull: options.onStorageFull,
  });
}
