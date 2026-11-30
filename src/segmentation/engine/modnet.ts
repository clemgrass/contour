import type { Mask } from '../types';

// Entrada y salida de MODNet, la calidad Rápido (ADR 0014). Según
// "Preprocesamiento" del informe del modelo: el lado menor a 512 px y los
// dos lados múltiplos de 32; píxeles RGB en (x/255 − 0,5)/0,5, en NCHW. La
// salida es la máscara entre 0 y 1, del mismo tamaño que la entrada.

export const MODNET_SHORT_SIDE = 512;
const MULTIPLE = 32;

// El lado menor pasa a 512, también si la foto es más chica. El mayor se
// escala igual y se redondea hacia abajo a un múltiplo de 32.
export function modnetInputSize(
  width: number,
  height: number,
): { width: number; height: number } {
  const scale = MODNET_SHORT_SIDE / Math.min(width, height);
  const long = (side: number) =>
    Math.max(
      MULTIPLE,
      Math.floor(Math.round(side * scale) / MULTIPLE) * MULTIPLE,
    );
  return width <= height
    ? { width: MODNET_SHORT_SIDE, height: long(height) }
    : { width: long(width), height: MODNET_SHORT_SIDE };
}

export function toInputTensor(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  const pixels = width * height;
  if (rgba.length !== pixels * 4) {
    throw new RangeError(
      `Se esperaban ${pixels * 4} bytes RGBA y llegaron ${rgba.length}.`,
    );
  }
  const tensor = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    tensor[i] = rgba[i * 4]! / 127.5 - 1;
    tensor[pixels + i] = rgba[i * 4 + 1]! / 127.5 - 1;
    tensor[2 * pixels + i] = rgba[i * 4 + 2]! / 127.5 - 1;
  }
  return tensor;
}

export function toMask(
  output: Float32Array,
  width: number,
  height: number,
): Mask {
  if (output.length !== width * height) {
    throw new RangeError(
      `Se esperaban ${width * height} valores y llegaron ${output.length}.`,
    );
  }
  const alpha = new Uint8ClampedArray(output.length);
  for (let i = 0; i < output.length; i++) {
    alpha[i] = Math.round(Math.min(1, Math.max(0, output[i]!)) * 255);
  }
  return { width, height, alpha };
}
