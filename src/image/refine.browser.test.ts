import { describe, expect, it } from 'vitest';
import { composeOnto, type MaskData } from './compose';
import { estimateForeground, kernelSizes } from './foreground';
import { refineEdges } from './refine';

// Corrección del halo en Chromium real (docs/specs/2026-11-30-halo.md).

const F0 = [235, 215, 180];
const B0 = [20, 30, 60];

// Máscara con un círculo y una rampa de `ramp` px (en píxeles de máscara).
function circleMask(width: number, height: number, ramp: number): MaskData {
  const alpha = new Uint8ClampedArray(width * height);
  const radius = Math.min(width, height) * 0.3;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2);
      const a = Math.min(1, Math.max(0, (radius + ramp / 2 - d) / ramp));
      alpha[y * width + x] = Math.round(a * 255);
    }
  }
  return { width, height, alpha };
}

// El α de la máscara a la resolución de la foto, igual que en composeOnto.
function scaledAlpha(mask: MaskData, width: number, height: number) {
  const small = new OffscreenCanvas(mask.width, mask.height);
  const pixels = new ImageData(mask.width, mask.height);
  mask.alpha.forEach((a, i) => (pixels.data[i * 4 + 3] = a));
  small.getContext('2d')?.putImageData(pixels, 0, 0);
  const big = new OffscreenCanvas(width, height);
  const context = big.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(small, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height).data;
  return Float32Array.from(
    { length: width * height },
    (_, i) => (data[i * 4 + 3] ?? 0) / 255,
  );
}

// Foto sintética: I = α·F0 + (1−α)·B0, con el α que verá la composición.
function photoFor(mask: MaskData, width: number, height: number) {
  const alpha = scaledAlpha(mask, width, height);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Sin canvas 2D');
  const pixels = context.createImageData(width, height);
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] ?? 0;
    for (let c = 0; c < 3; c++) {
      pixels.data[i * 4 + c] = Math.round(
        a * (F0[c] ?? 0) + (1 - a) * (B0[c] ?? 0),
      );
    }
    pixels.data[i * 4 + 3] = 255;
  }
  context.putImageData(pixels, 0, 0);
  return { photo: canvas.transferToImageBitmap(), alpha };
}

// Desvío máximo del borde compuesto sobre blanco frente a lo esperado.
// `cutoff` deja afuera los α casi 0 o casi 1, donde el desvío es mínimo.
function haloOverWhite(
  canvas: OffscreenCanvas,
  alpha: Float32Array,
  cutoff = 0.02,
): number {
  const data = canvas
    .getContext('2d')
    ?.getImageData(0, 0, canvas.width, canvas.height).data;
  if (!data) throw new Error('Sin canvas 2D');
  let worst = 0;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] ?? 0;
    if (a <= cutoff || a >= 1 - cutoff) continue;
    for (let c = 0; c < 3; c++) {
      const want = a * (F0[c] ?? 0) + (1 - a) * 255;
      worst = Math.max(worst, Math.abs((data[i * 4 + c] ?? 0) - want));
    }
  }
  return worst;
}

const WHITE = { kind: 'color', color: '#ffffff' } as const;

describe('refineEdges', () => {
  // Máscara de 150 × 100 con un borde de 2 px, agrandada 4 veces: una franja
  // de unos 8 px, como una máscara de modelo agrandada a la foto.
  const mask = circleMask(150, 100, 2);

  it('removes the gray halo over white', () => {
    const { photo, alpha } = photoFor(mask, 600, 400);
    expect(
      haloOverWhite(composeOnto(photo, mask, WHITE), alpha),
    ).toBeLessThanOrEqual(4);
  });

  it('shows the gray halo without the correction (control)', () => {
    const { photo, alpha } = photoFor(mask, 600, 400);
    const plain = composeOnto(photo, mask, WHITE, { refine: false });
    expect(haloOverWhite(plain, alpha)).toBeGreaterThanOrEqual(40);
  });

  it('matches the whole-image estimate across tile seams', () => {
    const { photo, alpha } = photoFor(mask, 600, 400);
    const canvas = new OffscreenCanvas(600, 400);
    canvas.getContext('2d')?.drawImage(photo, 0, 0);
    const original = canvas.getContext('2d')?.getImageData(0, 0, 600, 400).data;
    if (!original) throw new Error('Sin canvas 2D');
    refineEdges(canvas, photo, mask, { tile: 64 });
    const tiled = canvas.getContext('2d')?.getImageData(0, 0, 600, 400).data;
    if (!tiled) throw new Error('Sin canvas 2D');

    const image = new Float32Array(600 * 400 * 3);
    for (let i = 0; i < 600 * 400; i++) {
      for (let c = 0; c < 3; c++)
        image[i * 3 + c] = (original[i * 4 + c] ?? 0) / 255;
    }
    const whole = estimateForeground(image, alpha, 600, 400, kernelSizes(4));
    let worst = 0;
    for (let i = 0; i < alpha.length; i++) {
      const a = alpha[i] ?? 0;
      if (a <= 0 || a >= 1) continue;
      for (let c = 0; c < 3; c++) {
        worst = Math.max(
          worst,
          Math.abs((tiled[i * 4 + c] ?? 0) - (whole[i * 3 + c] ?? 0) * 255),
        );
      }
    }
    expect(worst).toBeLessThanOrEqual(2);
  });

  it('does not change anything with a binary mask', () => {
    const binary = circleMask(150, 100, 0.0001);
    binary.alpha.forEach((a, i) => (binary.alpha[i] = a >= 128 ? 255 : 0));
    // Sin agrandar: la máscara mide lo mismo que la foto, así que no hay
    // semitransparencias.
    const sameSize = { ...binary };
    const { photo } = photoFor(sameSize, 150, 100);
    const read = (canvas: OffscreenCanvas) =>
      canvas.getContext('2d')?.getImageData(0, 0, 150, 100).data;
    expect(read(composeOnto(photo, sameSize, WHITE))).toEqual(
      read(composeOnto(photo, sameSize, WHITE, { refine: false })),
    );
  });

  it('handles images smaller than a tile', () => {
    for (const [width, height] of [
      [10, 7],
      [1, 1],
    ] as const) {
      const { photo } = photoFor(circleMask(20, 20, 2), width, height);
      const canvas = composeOnto(photo, circleMask(20, 20, 2), WHITE);
      expect([canvas.width, canvas.height]).toEqual([width, height]);
    }
  });

  // Lo que pasa con casi todas las fotos reales: la primera pasada corre
  // reducida (2400 px → 1024) y F₁ y B̂₁ se interpolan de vuelta.
  it('removes the halo when the first pass runs reduced', () => {
    const wide = circleMask(600, 400, 2);
    const { photo, alpha } = photoFor(wide, 2400, 1600);
    expect(
      haloOverWhite(composeOnto(photo, wide, WHITE), alpha),
    ).toBeLessThanOrEqual(4);
  });

  // Foto más chica que la máscara: al achicarla, el suavizado podría mezclar
  // píxeles de máscara más allá de la holgura del filtro de teselas
  // (revisión final). Bordes alrededor de la costura de teselas en x = 256.
  it('corrects the edge when the photo is smaller than the mask', () => {
    for (let edgeAt = 650; edgeAt <= 660; edgeAt += 2) {
      const edge: MaskData = {
        width: 1024,
        height: 1024,
        alpha: new Uint8ClampedArray(1024 * 1024),
      };
      for (let y = 0; y < 1024; y++) {
        edge.alpha.fill(255, y * 1024, y * 1024 + edgeAt);
      }
      const { photo, alpha } = photoFor(edge, 400, 300);
      const canvas = composeOnto(photo, edge, WHITE);
      expect(haloOverWhite(canvas, alpha, 0)).toBeLessThanOrEqual(4);
    }
  });

  it('stays fast enough with 12 MP', () => {
    const big = circleMask(1024, 768, 2);
    const { photo } = photoFor(big, 4000, 3000);
    const canvas = new OffscreenCanvas(4000, 3000);
    canvas.getContext('2d')?.drawImage(photo, 0, 0);
    const started = performance.now();
    refineEdges(canvas, photo, big);
    const seconds = (performance.now() - started) / 1000;
    console.log(`refineEdges 12 MP: ${seconds.toFixed(2)} s`);
    expect(seconds).toBeLessThan(15);
  });
});
