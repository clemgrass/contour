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

// El motor de quitar fondos. En el build de pruebas es FakeSegmenter; en
// producción no hay motor hasta el #29, y la interfaz no deja elegir fotos.
export async function loadSegmenter(): Promise<
  import('./types').Segmenter | null
> {
  if (import.meta.env.MODE === 'e2e') {
    const { createFakeSegmenter, readFakeOptions } =
      await import('./fake/fake-segmenter');
    return createFakeSegmenter(readFakeOptions(location.search));
  }
  return null;
}
