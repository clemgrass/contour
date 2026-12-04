// Contrato entre la interfaz y el motor (ADR 0005; spec de la app, "La
// interfaz Segmenter"). La interfaz solo conoce estos tipos: el motor real
// (#29) y FakeSegmenter los cumplen igual.

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// Las tres calidades (ADR 0014).
export type Quality = 'fast' | 'normal' | 'detail';

export const QUALITIES: readonly Quality[] = ['fast', 'normal', 'detail'];

// Estado de cada calidad en el navegador (spec de la app, "Estado de cada
// calidad").
export type ModelState =
  'absent' | 'downloading' | 'assembling' | 'ready' | 'stored' | 'failed';

export type PrepareProgress =
  { phase: 'download'; loaded: number; total: number } | { phase: 'assemble' };

// Alfa de 0 a 255, del tamaño de entrada del modelo. La interfaz la escala a
// la foto.
export interface Mask {
  width: number;
  height: number;
  alpha: Uint8ClampedArray;
}

export interface ModelError {
  kind:
    | 'offline'
    | 'download-failed'
    | 'integrity-failed'
    | 'out-of-memory'
    | 'aborted'
    | 'unexpected';
  message?: string;
}

export interface SegmentError {
  // `no-subject`: la máscara salió vacía (ADR 0024).
  kind: 'no-subject' | 'out-of-memory' | 'aborted' | 'unexpected';
  message?: string;
}

export interface Segmenter {
  // Baja (si falta) y arma la calidad. Informa bytes y fase.
  prepare(
    quality: Quality,
    onProgress: (progress: PrepareProgress) => void,
    signal: AbortSignal,
  ): Promise<Result<void, ModelError>>;
  // Devuelve una máscara alfa del tamaño de entrada del modelo.
  segment(
    image: ImageBitmap,
    quality: Quality,
    signal: AbortSignal,
  ): Promise<Result<Mask, SegmentError>>;
  status(quality: Quality): ModelState;
  release(quality: Quality): void;
  clearStored(): Promise<void>;
  // La respuesta a "¿Guardar la calidad?" (ADR 0023): con `true`, lo bajado
  // se guarda en el navegador; con `false`, nada.
  keepStored(keep: boolean): void;
  // Resuelve cuando el motor no tiene ninguna inferencia corriendo, también
  // las abortadas: ORT no se corta a mitad (la marca de caída, #77).
  idle(): Promise<void>;
}
