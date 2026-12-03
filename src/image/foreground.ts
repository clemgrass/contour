// Color del sujeto en el borde semitransparente (corrección del halo).
// Blur-Fusion x2: M. Forte, "Approximate Fast Foreground Colour Estimation",
// ICIP 2021 (docs/investigacion/2026-11-30-halo.md). Implementación propia
// desde las fórmulas: el código de referencia no tiene licencia.
//
// Las imágenes son Float32Array con RGB en [0, 1] (3 canales) y alfa en
// [0, 1] (1 canal), fila por fila.

// Para no dividir por casi cero lejos del sujeto (o del fondo).
const EPSILON = 1e-6;

function checkSize(
  array: Float32Array,
  width: number,
  height: number,
  channels: number,
) {
  if (array.length !== width * height * channels) {
    throw new Error(
      `El arreglo tiene ${array.length} valores y su tamaño pide ${width * height * channels}`,
    );
  }
}

// Promedio de caja de `size × size`, centrada. En los bordes promedia solo
// los píxeles dentro de la imagen. Separable, con sumas corridas: el costo
// no depende de `size`.
export function boxBlur(
  src: Float32Array,
  width: number,
  height: number,
  channels: number,
  size: number,
): Float32Array {
  checkSize(src, width, height, channels);
  const before = Math.floor((size - 1) / 2);
  const after = size - 1 - before;
  const horizontal = new Float32Array(src.length);
  const out = new Float32Array(src.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let c = 0; c < channels; c++) {
      let sum = 0;
      // La ventana de x es [x - before, x + after], recortada a la imagen.
      for (let x = 0; x <= Math.min(after, width - 1); x++) {
        sum += src[(row + x) * channels + c] ?? 0;
      }
      for (let x = 0; x < width; x++) {
        const lo = Math.max(0, x - before);
        const hi = Math.min(width - 1, x + after);
        horizontal[(row + x) * channels + c] = sum / (hi - lo + 1);
        const enter = x + after + 1;
        const leave = x - before;
        if (enter < width) sum += src[(row + enter) * channels + c] ?? 0;
        if (leave >= 0) sum -= src[(row + leave) * channels + c] ?? 0;
      }
    }
  }

  for (let x = 0; x < width; x++) {
    for (let c = 0; c < channels; c++) {
      let sum = 0;
      for (let y = 0; y <= Math.min(after, height - 1); y++) {
        sum += horizontal[(y * width + x) * channels + c] ?? 0;
      }
      for (let y = 0; y < height; y++) {
        const lo = Math.max(0, y - before);
        const hi = Math.min(height - 1, y + after);
        out[(y * width + x) * channels + c] = sum / (hi - lo + 1);
        const enter = y + after + 1;
        const leave = y - before;
        if (enter < height) {
          sum += horizontal[(enter * width + x) * channels + c] ?? 0;
        }
        if (leave >= 0)
          sum -= horizontal[(leave * width + x) * channels + c] ?? 0;
      }
    }
  }
  return out;
}

// Una pasada: F̂ = blur(F·α)/blur(α), B̂ = blur(B·(1−α))/blur(1−α) y
// F = F̂ + α·(I − α·F̂ − (1−α)·B̂), recortado a [0, 1].
export function blurFusion(
  image: Float32Array,
  fg: Float32Array,
  bg: Float32Array,
  alpha: Float32Array,
  width: number,
  height: number,
  size: number,
): { fg: Float32Array; bgBlur: Float32Array } {
  const pixels = width * height;
  checkSize(image, width, height, 3);
  checkSize(fg, width, height, 3);
  checkSize(bg, width, height, 3);
  checkSize(alpha, width, height, 1);

  const weightedFg = new Float32Array(pixels * 3);
  const weightedBg = new Float32Array(pixels * 3);
  const inverse = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) {
    const a = alpha[i] ?? 0;
    inverse[i] = 1 - a;
    for (let c = 0; c < 3; c++) {
      weightedFg[i * 3 + c] = (fg[i * 3 + c] ?? 0) * a;
      weightedBg[i * 3 + c] = (bg[i * 3 + c] ?? 0) * (1 - a);
    }
  }
  const blurFg = boxBlur(weightedFg, width, height, 3, size);
  const blurBg = boxBlur(weightedBg, width, height, 3, size);
  const blurAlpha = boxBlur(alpha, width, height, 1, size);
  const blurInverse = boxBlur(inverse, width, height, 1, size);

  const outFg = new Float32Array(pixels * 3);
  const outBg = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    const a = alpha[i] ?? 0;
    const sumA = blurAlpha[i] ?? 0;
    const sumInverse = blurInverse[i] ?? 0;
    for (let c = 0; c < 3; c++) {
      const k = i * 3 + c;
      const pixel = image[k] ?? 0;
      const fgHat = sumA > EPSILON ? (blurFg[k] ?? 0) / sumA : pixel;
      const bgHat =
        sumInverse > EPSILON ? (blurBg[k] ?? 0) / sumInverse : pixel;
      const fused = fgHat + a * (pixel - a * fgHat - (1 - a) * bgHat);
      outFg[k] = Math.min(1, Math.max(0, fused));
      outBg[k] = bgHat;
    }
  }
  return { fg: outFg, bgBlur: outBg };
}

// x2: la primera pasada con F = B = I y la caja grande; la segunda con lo
// que dejó la primera y la caja chica.
export function estimateForeground(
  image: Float32Array,
  alpha: Float32Array,
  width: number,
  height: number,
  sizes: { large: number; small: number },
): Float32Array {
  const first = blurFusion(
    image,
    image,
    image,
    alpha,
    width,
    height,
    sizes.large,
  );
  return blurFusion(
    image,
    first.fg,
    first.bgBlur,
    alpha,
    width,
    height,
    sizes.small,
  ).fg;
}

// El error depende de cuán ancha es la caja grande frente a la franja del
// borde (medido: unas 11 veces o más da el resultado esperado). La franja la
// define la máscara del modelo agrandada a la foto, así que las cajas se
// escalan con ese factor (`upscale` = lado mayor de la foto / de la máscara):
// la grande es 24 veces un borde suave de 2 px de la máscara. Nunca menos
// de 3. Se ajusta con el modelo real en el #29.
// Cuánto se agranda la máscara para cubrir la foto. Si no tiene la forma de
// la foto (Rápido con el tope de píxeles, 52c), cada eje crece distinto: se
// toma el que más crece, para que la franja del borde quede cubierta en los
// dos ejes.
export function maskUpscale(
  width: number,
  height: number,
  mask: { width: number; height: number },
): number {
  return Math.max(width / mask.width, height / mask.height);
}

export function kernelSizes(upscale: number): { large: number; small: number } {
  return {
    large: Math.max(3, Math.round(48 * upscale)),
    small: Math.max(3, Math.round(3 * upscale)),
  };
}
