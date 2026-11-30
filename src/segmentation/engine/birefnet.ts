import type { Mask } from '../types';

// Entrada y salida de BiRefNet_lite, las calidades Normal y Máximo detalle
// (ADR 0014; informe del modelo, "Preprocesamiento"). La foto entra cuadrada,
// sin mantener la proporción, en RGB normalizado con la media y la
// desviación de ImageNet, en NCHW. La salida son logits del mismo tamaño.

export const BIREFNET_SIZE = { normal: 512, detail: 1024 } as const;

const MEAN = [0.485, 0.456, 0.406] as const;
const STD = [0.229, 0.224, 0.225] as const;

export function toBirefnetTensor(
  rgba: Uint8ClampedArray,
  size: number,
): Float32Array {
  const pixels = size * size;
  if (rgba.length !== pixels * 4) {
    throw new RangeError(
      `Se esperaban ${pixels * 4} bytes RGBA y llegaron ${rgba.length}.`,
    );
  }
  const tensor = new Float32Array(pixels * 3);
  for (let channel = 0; channel < 3; channel++) {
    const mean = MEAN[channel]!;
    const std = STD[channel]!;
    const offset = channel * pixels;
    for (let i = 0; i < pixels; i++) {
      tensor[offset + i] = (rgba[i * 4 + channel]! / 255 - mean) / std;
    }
  }
  return tensor;
}

export function logitsToMask(logits: Float32Array, size: number): Mask {
  if (logits.length !== size * size) {
    throw new RangeError(
      `Se esperaban ${size * size} valores y llegaron ${logits.length}.`,
    );
  }
  const alpha = new Uint8ClampedArray(logits.length);
  for (let i = 0; i < logits.length; i++) {
    alpha[i] = Math.round(255 / (1 + Math.exp(-logits[i]!)));
  }
  return { width: size, height: size, alpha };
}
