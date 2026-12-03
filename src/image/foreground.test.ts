import { describe, expect, it } from 'vitest';
import {
  boxBlur,
  estimateForeground,
  kernelSizes,
  maskUpscale,
} from './foreground';

// Blur-Fusion x2 (Forte, ICIP 2021), docs/investigacion/2026-11-30-halo.md.

const F0 = [235, 215, 180];
const B0 = [20, 30, 60];

// Imagen sintética: un círculo con una rampa lineal de `ramp` px en el borde.
function synthetic(
  size: number,
  ramp: number,
  subject: (x: number) => number[] = () => F0,
) {
  const image = new Float32Array(size * size * 3);
  const alpha = new Float32Array(size * size);
  const truth = new Float32Array(size * size * 3);
  const center = size / 2;
  const radius = size * 0.3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center);
      const a = Math.min(1, Math.max(0, (radius + ramp / 2 - distance) / ramp));
      alpha[i] = a;
      const f = subject(x);
      for (let c = 0; c < 3; c++) {
        const fg = (f[c] ?? 0) / 255;
        const bg = (B0[c] ?? 0) / 255;
        truth[i * 3 + c] = fg;
        image[i * 3 + c] = a * fg + (1 - a) * bg;
      }
    }
  }
  return { image, alpha, truth };
}

// Desvío máximo del borde compuesto sobre blanco, en niveles de 8 bits.
function halo(
  fg: Float32Array,
  truth: Float32Array,
  alpha: Float32Array,
): number {
  let worst = 0;
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] ?? 0;
    if (a <= 0 || a >= 1) continue;
    for (let c = 0; c < 3; c++) {
      const got = a * (fg[i * 3 + c] ?? 0);
      const want = a * (truth[i * 3 + c] ?? 0);
      worst = Math.max(worst, Math.abs(got - want) * 255);
    }
  }
  return worst;
}

describe('boxBlur', () => {
  it('matches a naive average, also at the borders', () => {
    const width = 7;
    const height = 5;
    const src = Float32Array.from({ length: width * height }, (_, i) => i % 11);
    const out = boxBlur(src, width, height, 1, 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            sum += src[ny * width + nx] ?? 0;
            count += 1;
          }
        }
        expect(out[y * width + x]).toBeCloseTo(sum / count, 5);
      }
    }
  });

  it('rejects arrays of the wrong size', () => {
    expect(() => boxBlur(new Float32Array(5), 3, 3, 1, 3)).toThrow(/tamaño/);
  });
});

describe('estimateForeground', () => {
  // Las cajas del artículo (90 y 6). El error depende de cuán ancha es la
  // franja frente a la caja grande: con una franja de 8 px el método da lo
  // esperado; con una de 16 px corrige solo en parte (medido, ledger del
  // plan). Con máscaras reales se ajusta en el #29.
  const sizes = { large: 90, small: 6 };

  it('removes the halo over white', () => {
    const { image, alpha, truth } = synthetic(400, 8);
    const fg = estimateForeground(image, alpha, 400, 400, sizes);
    expect(halo(fg, truth, alpha)).toBeLessThanOrEqual(4);
  });

  it('still reduces the halo with a wide, soft band', () => {
    const { image, alpha, truth } = synthetic(400, 16);
    const fg = estimateForeground(image, alpha, 400, 400, sizes);
    expect(halo(fg, truth, alpha)).toBeLessThanOrEqual(10);
  });

  it('shows the halo without the correction (control)', () => {
    const { image, alpha, truth } = synthetic(400, 8);
    expect(halo(image, truth, alpha)).toBeGreaterThanOrEqual(50);
  });

  it('leaves the image unchanged when alpha is only 0 and 1', () => {
    const { image, alpha } = synthetic(100, 0.0001);
    for (let i = 0; i < alpha.length; i++) alpha[i] = alpha[i]! >= 0.5 ? 1 : 0;
    const fg = estimateForeground(image, alpha, 100, 100, sizes);
    for (let i = 0; i < alpha.length; i++) {
      if (alpha[i] === 1) {
        for (let c = 0; c < 3; c++) {
          expect(fg[i * 3 + c]).toBeCloseTo(image[i * 3 + c] ?? 0, 6);
        }
      }
    }
  });

  it('handles alpha all 0 and all 1 without NaN', () => {
    const image = new Float32Array(10 * 10 * 3).fill(0.4);
    for (const value of [0, 1]) {
      const fg = estimateForeground(
        image,
        new Float32Array(100).fill(value),
        10,
        10,
        sizes,
      );
      expect(fg.every((v) => Number.isFinite(v))).toBe(true);
    }
  });

  // Cerca de donde se juntan dos colores del sujeto, la caja grande los
  // mezcla y la pasada fina lo corrige solo en parte (propio del método).
  // Lejos de la unión el borde queda como con un solo color.
  it('keeps a two-color subject right away from where the colors meet', () => {
    const red = [220, 40, 40];
    const white = [250, 250, 250];
    const { image, alpha, truth } = synthetic(400, 8, (x) =>
      x < 200 ? red : white,
    );
    const fg = estimateForeground(image, alpha, 400, 400, sizes);
    const errors: { error: number; x: number }[] = [];
    for (let i = 0; i < alpha.length; i++) {
      const a = alpha[i] ?? 0;
      if (a <= 0 || a >= 1) continue;
      let error = 0;
      for (let c = 0; c < 3; c++) {
        const k = i * 3 + c;
        error = Math.max(
          error,
          a * Math.abs((fg[k] ?? 0) - (truth[k] ?? 0)) * 255,
        );
      }
      errors.push({ error, x: i % 400 });
    }
    const far = errors.filter(({ x }) => Math.abs(x - 200) > sizes.large / 2);
    expect(Math.max(...far.map(({ error }) => error))).toBeLessThanOrEqual(4);
    const sorted = errors.map(({ error }) => error).sort((p, q) => p - q);
    expect(sorted[Math.floor(sorted.length * 0.9)]).toBeLessThanOrEqual(10);
  });
});

describe('kernelSizes', () => {
  // La franja del borde la define la máscara agrandada a la foto: las cajas
  // se escalan con cuánto se agranda (foto / máscara, por el lado mayor).
  it('scales the boxes with the mask upscale factor', () => {
    expect(kernelSizes(1)).toEqual({ large: 48, small: 3 });
    expect(kernelSizes(4)).toEqual({ large: 192, small: 12 });
  });

  it('never goes under 3', () => {
    expect(kernelSizes(0.05)).toEqual({ large: 3, small: 3 });
  });
});

// Menor de la revisión del 52c: una máscara que no tiene la forma de la foto
// se agranda distinto en cada eje; las cajas siguen al eje que más crece.
describe('maskUpscale', () => {
  it('is the photo over the mask when both have the same shape', () => {
    expect(maskUpscale(2048, 1024, { width: 1024, height: 512 })).toBe(2);
  });

  it('follows the axis that grows the most', () => {
    expect(maskUpscale(1000, 1000, { width: 100, height: 50 })).toBe(20);
    expect(maskUpscale(1000, 1000, { width: 50, height: 100 })).toBe(20);
  });

  it('is under 1 when the photo is smaller than the mask', () => {
    expect(maskUpscale(256, 256, { width: 512, height: 512 })).toBe(0.5);
  });
});
