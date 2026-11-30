import type { MaskData } from './mask';
import { blurFusion, kernelSizes } from './foreground';

// Corrección del halo en el worker (docs/specs/2026-11-30-halo.md): estima el
// color del sujeto en la franja del borde con Blur-Fusion x2 y lo escribe en
// el canvas de la foto, antes de recortarla.
//
// Memoria acotada a 50 MP:
// - la primera pasada (caja grande) corre sobre una versión reducida;
// - la segunda (caja chica) corre por teselas, solo donde hay borde, y lee
//   los píxeles originales desde el bitmap, no desde el canvas ya cambiado.

function context2d(
  canvas: OffscreenCanvas,
  smooth = true,
): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Sin canvas 2D');
  context.imageSmoothingEnabled = smooth;
  context.imageSmoothingQuality = 'high';
  return context;
}

function maskCanvas(mask: MaskData): OffscreenCanvas {
  const canvas = new OffscreenCanvas(mask.width, mask.height);
  const pixels = new ImageData(mask.width, mask.height);
  for (let i = 0; i < mask.alpha.length; i++) {
    pixels.data[i * 4 + 3] = mask.alpha[i] ?? 0;
  }
  context2d(canvas).putImageData(pixels, 0, 0);
  return canvas;
}

// La región (x, y, width, height) de `source` dibujado a escala
// `fullWidth × fullHeight`, la misma transformación que usa composeOnto.
// Lee solo esa parte del origen (recorte de origen de drawImage): dibujar
// el bitmap completo desplazado cuesta lo mismo que la foto entera.
function readRegion(
  source: OffscreenCanvas | ImageBitmap,
  fullWidth: number,
  fullHeight: number,
  x: number,
  y: number,
  width: number,
  height: number,
): ImageData {
  const canvas = new OffscreenCanvas(width, height);
  const context = context2d(canvas);
  const sx = source.width / fullWidth;
  const sy = source.height / fullHeight;
  context.drawImage(
    source,
    x * sx,
    y * sy,
    width * sx,
    height * sy,
    0,
    0,
    width,
    height,
  );
  return context.getImageData(0, 0, width, height);
}

function rgbOf(data: Uint8ClampedArray, pixels: number): Float32Array {
  const rgb = new Float32Array(pixels * 3);
  for (let i = 0; i < pixels; i++) {
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (data[i * 4 + c] ?? 0) / 255;
  }
  return rgb;
}

function alphaOf(data: Uint8ClampedArray, pixels: number): Float32Array {
  const alpha = new Float32Array(pixels);
  for (let i = 0; i < pixels; i++) alpha[i] = (data[i * 4 + 3] ?? 0) / 255;
  return alpha;
}

// Interpolación bilineal de un arreglo RGB reducido en el punto (fx, fy),
// en coordenadas del arreglo reducido.
function sample(
  rgb: Float32Array,
  width: number,
  height: number,
  fx: number,
  fy: number,
  out: Float32Array,
  at: number,
) {
  const x = Math.min(width - 1, Math.max(0, fx));
  const y = Math.min(height - 1, Math.max(0, fy));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  for (let c = 0; c < 3; c++) {
    const a = rgb[(y0 * width + x0) * 3 + c] ?? 0;
    const b = rgb[(y0 * width + x1) * 3 + c] ?? 0;
    const d = rgb[(y1 * width + x0) * 3 + c] ?? 0;
    const e = rgb[(y1 * width + x1) * 3 + c] ?? 0;
    out[at + c] =
      (a * (1 - tx) + b * tx) * (1 - ty) + (d * (1 - tx) + e * tx) * ty;
  }
}

// Qué teselas pueden tener borde, mirando la máscara chica: una tesela lo
// tiene si su región en la máscara (con un píxel de holgura por la
// interpolación) trae un α entre 0 y 255, o mezcla 0 y 255.
function edgeTiles(
  mask: MaskData,
  width: number,
  height: number,
  tile: number,
): (x0: number, y0: number) => boolean {
  const sx = mask.width / width;
  const sy = mask.height / height;
  return (x0, y0) => {
    const mx0 = Math.max(0, Math.floor(x0 * sx) - 1);
    const my0 = Math.max(0, Math.floor(y0 * sy) - 1);
    const mx1 = Math.min(mask.width - 1, Math.ceil((x0 + tile) * sx) + 1);
    const my1 = Math.min(mask.height - 1, Math.ceil((y0 + tile) * sy) + 1);
    let zero = false;
    let full = false;
    for (let y = my0; y <= my1; y++) {
      for (let x = mx0; x <= mx1; x++) {
        const a = mask.alpha[y * mask.width + x] ?? 0;
        if (a > 0 && a < 255) return true;
        if (a === 0) zero = true;
        else full = true;
        if (zero && full) return true;
      }
    }
    return false;
  };
}

export function refineEdges(
  canvas: OffscreenCanvas,
  photo: ImageBitmap,
  mask: MaskData,
  options: { tile?: number; reducedSide?: number } = {},
): void {
  const tile = options.tile ?? 256;
  const reducedSide = options.reducedSide ?? 1024;
  const { width, height } = canvas;
  const longSide = Math.max(width, height);
  const upscale = longSide / Math.max(mask.width, mask.height);
  const { large, small } = kernelSizes(upscale);
  const alphaSource = maskCanvas(mask);

  // Primera pasada, reducida: F = B = I y la caja grande, escalada.
  const scale = Math.min(1, reducedSide / longSide);
  const reducedWidth = Math.max(1, Math.round(width * scale));
  const reducedHeight = Math.max(1, Math.round(height * scale));
  const reducedPixels = reducedWidth * reducedHeight;
  const reducedImage = rgbOf(
    readRegion(
      photo,
      reducedWidth,
      reducedHeight,
      0,
      0,
      reducedWidth,
      reducedHeight,
    ).data,
    reducedPixels,
  );
  const reducedAlpha = alphaOf(
    readRegion(
      alphaSource,
      reducedWidth,
      reducedHeight,
      0,
      0,
      reducedWidth,
      reducedHeight,
    ).data,
    reducedPixels,
  );
  const first = blurFusion(
    reducedImage,
    reducedImage,
    reducedImage,
    reducedAlpha,
    reducedWidth,
    reducedHeight,
    Math.max(3, Math.round(large * scale)),
  );

  // Segunda pasada por teselas, con un margen que cubre la caja chica.
  const context = context2d(canvas);
  const margin = small;
  const mayHaveEdge = edgeTiles(mask, width, height, tile);
  for (let y0 = 0; y0 < height; y0 += tile) {
    for (let x0 = 0; x0 < width; x0 += tile) {
      // Sin borde en la máscara chica, la tesela no se lee ni se toca.
      if (!mayHaveEdge(x0, y0)) continue;
      const x1 = Math.min(width, x0 + tile);
      const y1 = Math.min(height, y0 + tile);
      const rx = Math.max(0, x0 - margin);
      const ry = Math.max(0, y0 - margin);
      const rw = Math.min(width, x1 + margin) - rx;
      const rh = Math.min(height, y1 + margin) - ry;
      const pixels = rw * rh;

      const alphaData = readRegion(
        alphaSource,
        width,
        height,
        rx,
        ry,
        rw,
        rh,
      ).data;
      let band = false;
      for (let y = y0 - ry; y < y1 - ry && !band; y++) {
        for (let x = x0 - rx; x < x1 - rx; x++) {
          const a = alphaData[(y * rw + x) * 4 + 3] ?? 0;
          if (a > 0 && a < 255) {
            band = true;
            break;
          }
        }
      }
      if (!band) continue;

      const region = readRegion(photo, width, height, rx, ry, rw, rh);
      const image = rgbOf(region.data, pixels);
      const alpha = alphaOf(alphaData, pixels);
      const fg = new Float32Array(pixels * 3);
      const bg = new Float32Array(pixels * 3);
      for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
          const fx = (rx + x + 0.5) * scale - 0.5;
          const fy = (ry + y + 0.5) * scale - 0.5;
          const at = (y * rw + x) * 3;
          sample(first.fg, reducedWidth, reducedHeight, fx, fy, fg, at);
          sample(first.bgBlur, reducedWidth, reducedHeight, fx, fy, bg, at);
        }
      }
      const second = blurFusion(image, fg, bg, alpha, rw, rh, small);

      // Solo los píxeles del borde; el resto queda como estaba.
      for (let y = y0 - ry; y < y1 - ry; y++) {
        for (let x = x0 - rx; x < x1 - rx; x++) {
          const i = y * rw + x;
          const a = alphaData[i * 4 + 3] ?? 0;
          if (a <= 0 || a >= 255) continue;
          for (let c = 0; c < 3; c++) {
            region.data[i * 4 + c] = Math.round(
              (second.fg[i * 3 + c] ?? 0) * 255,
            );
          }
        }
      }
      context.putImageData(region, rx, ry, x0 - rx, y0 - ry, x1 - x0, y1 - y0);
    }
  }
}
