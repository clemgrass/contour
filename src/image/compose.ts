import type { MaskData } from './mask';
import { refineEdges } from './refine';

// Composición del resultado (spec de la app, "Salida"): la foto recortada
// por la máscara, sobre transparente o sobre un color. Corre en el worker de
// compose.worker.ts, fuera del hilo principal; las funciones son puras para
// poder probarlas en Browser Mode sin el worker.

export type Background =
  { kind: 'transparent' } | { kind: 'color'; color: string };

export type { MaskData } from './mask';

function context2d(canvas: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  return context;
}

// A la resolución de la foto. La máscara se escala con suavizado; con un
// color, el fondo va debajo del sujeto y queda totalmente opaco (alfa 255),
// así el blanco es (255, 255, 255) exacto.
export function composeOnto(
  photo: ImageBitmap,
  mask: MaskData,
  background: Background,
  options: { refine?: boolean } = {},
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(photo.width, photo.height);
  const context = context2d(canvas);
  context.drawImage(photo, 0, 0);
  // Corrige el color del borde antes de recortar (issue 39). Se puede
  // apagar solo para comparar en los tests.
  if (options.refine !== false) refineEdges(canvas, photo, mask);

  const small = new OffscreenCanvas(mask.width, mask.height);
  const pixels = new ImageData(mask.width, mask.height);
  for (let i = 0; i < mask.alpha.length; i++) {
    pixels.data[i * 4 + 3] = mask.alpha[i] ?? 0;
  }
  context2d(small).putImageData(pixels, 0, 0);

  context.globalCompositeOperation = 'destination-in';
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(small, 0, 0, photo.width, photo.height);

  if (background.kind === 'color') {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = background.color;
    context.fillRect(0, 0, photo.width, photo.height);
  }
  context.globalCompositeOperation = 'source-over';
  return canvas;
}

// PNG del navegador: solo IHDR, IDAT e IEND, sin metadatos (decisión del
// usuario, issue 38).
export function encodePng(canvas: OffscreenCanvas): Promise<Blob> {
  return canvas.convertToBlob({ type: 'image/png' });
}

// Vista previa con el lado mayor en `maxSide` como mucho.
export function shrink(canvas: OffscreenCanvas, maxSide: number): ImageBitmap {
  const scale = Math.min(1, maxSide / Math.max(canvas.width, canvas.height));
  const width = Math.max(1, Math.round(canvas.width * scale));
  const height = Math.max(1, Math.round(canvas.height * scale));
  const preview = new OffscreenCanvas(width, height);
  const context = context2d(preview);
  context.imageSmoothingQuality = 'high';
  context.drawImage(canvas, 0, 0, width, height);
  return preview.transferToImageBitmap();
}
