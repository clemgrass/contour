// API pública de la zona image (ADR 0005): la interfaz solo importa desde
// aquí.
export { readDimensions, type Dimensions } from './dimensions';
export { sniffType, type PhotoType } from './sniff';
