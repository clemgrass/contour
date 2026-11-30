// Forma de `manifest.json` (docs/specs/2026-11-30-artefactos-modelo.md). Lo
// genera scripts/model/build-model.py y fija el SHA-256 de cada trozo y de
// cada archivo armado (ADR 0016, 0021).

// Las calidades de la ADR 0014. `model` no importa `segmentation`, así que se
// repiten aquí.
export type Quality = 'fast' | 'normal' | 'detail';

// Cómo pasar de los trozos al archivo armado:
// - `gzip`: concatenar y descomprimir;
// - `gzip-shuffle16`: además, deshacer el byte shuffle de 16 bits.
export type ModelEncoding = 'gzip' | 'gzip-shuffle16';

export interface ModelChunk {
  // `<16 primeros caracteres del SHA-256>.bin`
  name: string;
  sha256: string;
  bytes: number;
}

export interface ModelFile {
  // 8 primeros caracteres del SHA-256 del archivo armado.
  dir: string;
  // SHA-256 y tamaño del archivo armado.
  sha256: string;
  bytes: number;
  encoding: ModelEncoding;
  chunks: ModelChunk[];
}

export type ModelFileId = 'weights' | 'graph512' | 'graph1024' | 'modnet';

export interface ModelManifest {
  files: Record<ModelFileId, ModelFile>;
  // Qué archivos baja cada calidad.
  qualities: Record<Quality, ModelFileId[]>;
}
