import type { Background, MaskData } from './compose';

// Mensajes entre composer.ts (hilo principal) y compose.worker.ts.

export interface ComposeRequest {
  id: number;
  file: File;
  mask: MaskData;
  background: Background;
  previewMax: number;
}

export type ComposeResponse =
  | {
      id: number;
      ok: true;
      png: Blob;
      preview: ImageBitmap;
      width: number;
      height: number;
      // CRC-32 del PNG, para el ZIP de "Guardar todo".
      crc: number;
    }
  | { id: number; ok: false };
