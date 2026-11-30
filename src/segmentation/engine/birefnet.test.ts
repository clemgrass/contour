import { describe, expect, it } from 'vitest';
import { BIREFNET_SIZE, logitsToMask, toBirefnetTensor } from './birefnet';

// Entrada y salida de BiRefNet_lite (informe del modelo, "Preprocesamiento").

describe('BiRefNet', () => {
  it('uses 512 for Normal and 1024 for Maximum detail', () => {
    expect(BIREFNET_SIZE).toEqual({ normal: 512, detail: 1024 });
  });

  it('normalizes with the ImageNet mean and deviation, in NCHW', () => {
    const tensor = toBirefnetTensor(
      new Uint8ClampedArray([255, 0, 128, 255]),
      1,
    );
    const expected = [
      (1 - 0.485) / 0.229,
      (0 - 0.456) / 0.224,
      (128 / 255 - 0.406) / 0.225,
    ];
    expected.forEach((value, i) => expect(tensor[i]).toBeCloseTo(value, 5));
  });

  it('rejects a buffer of the wrong size', () => {
    expect(() => toBirefnetTensor(new Uint8ClampedArray(4), 2)).toThrow(
      RangeError,
    );
  });

  it('turns logits into a mask with sigmoid', () => {
    const mask = logitsToMask(new Float32Array([0, 100, -100, 2]), 2);
    expect(mask.width).toBe(2);
    expect(mask.height).toBe(2);
    expect([...mask.alpha]).toEqual([128, 255, 0, 225]);
  });
});
