// API pública de la zona image (ADR 0005): la interfaz solo importa desde
// aquí.
export { readDimensions, type Dimensions } from './dimensions';
export { sniffType, type PhotoType } from './sniff';
export {
  checkHeader,
  MAX_BYTES,
  MAX_PIXELS,
  readPhoto,
  type InputError,
  type Photo,
} from './read-photo';
export type { Background, MaskData } from './compose';
export { createComposer, type Composed, type Composer } from './composer';
export { crc32 } from './crc32';
export { zipBlob, ZIP_MAX_BYTES, type ZipEntry } from './zip';
// La política `contour-worker` de Trusted Types: la usa también el worker del
// motor (segmentation/engine).
export { trustedWorkerUrl } from './worker-url';
