import { QUALITIES, type Quality } from '../segmentation';

// Lo que la app todavía no ofrece en producción. Hasta el #51 el motor real
// solo tiene Rápido (decisión del usuario, 2026-11-30): Normal y Máximo
// detalle muestran "Muy pronto". El build de pruebas, con FakeSegmenter,
// tiene las tres.
export const AVAILABLE_QUALITIES: readonly Quality[] =
  import.meta.env.MODE === 'e2e' ? QUALITIES : ['fast'];
