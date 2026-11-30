// Alfa de 0 a 255. Misma forma que `Mask` de segmentation: image no importa
// otras zonas (ADR 0005). Va en su propio archivo para que compose y refine
// lo compartan sin un ciclo.
export interface MaskData {
  width: number;
  height: number;
  alpha: Uint8ClampedArray;
}
