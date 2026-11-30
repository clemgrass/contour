import type {
  Mask,
  ModelError,
  ModelState,
  PrepareProgress,
  Quality,
  Result,
  SegmentError,
} from '../types';

// Mensajes entre el Segmenter remoto (hilo principal) y el worker del motor
// (docs/specs/2026-11-30-motor-rapido.md).

export type EngineRequest =
  | { type: 'prepare'; id: number; quality: Quality }
  | { type: 'segment'; id: number; quality: Quality; image: ImageBitmap }
  | { type: 'abort'; id: number }
  | { type: 'release'; quality: Quality }
  | { type: 'clear'; id: number };

export type EngineResponse =
  // El primer mensaje del worker: qué calidades ya están en OPFS.
  | { type: 'hello'; stored: Quality[]; threads: number; isolated: boolean }
  | { type: 'state'; quality: Quality; state: ModelState }
  | { type: 'progress'; id: number; progress: PrepareProgress }
  | {
      type: 'done';
      id: number;
      result: Result<Mask | null, ModelError | SegmentError>;
    };
