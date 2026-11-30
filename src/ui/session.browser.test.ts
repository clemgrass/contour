import { describe, expect, it, vi } from 'vitest';
import type { InputError, Photo } from '../image';
import type { Mask, Result, Segmenter, SegmentError } from '../segmentation';
import { createSession } from './session.svelte';

// La sesión en Chromium real (ADR 0009): ciclo de vida de los bitmaps,
// cancelación y errores inesperados, con dobles propios de readPhoto y
// Segmenter. Un ImageBitmap cerrado mide 0 × 0.

function bitmap(): ImageBitmap {
  const canvas = new OffscreenCanvas(60, 40);
  canvas.getContext('2d')?.fillRect(0, 0, 60, 40);
  return canvas.transferToImageBitmap();
}

const file = (name: string) => new File([new Uint8Array(4)], name);
const MASK: Mask = { width: 1, height: 1, alpha: new Uint8ClampedArray(1) };

// Un segmenter que ya está listo y termina cuando el test lo decide.
function controlledSegmenter() {
  let finish: (result: Result<Mask, SegmentError>) => void = () => {};
  const segmenter: Segmenter = {
    prepare: () => Promise.resolve({ ok: true, value: undefined }),
    segment: () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    status: () => 'ready',
    release: () => {},
    clearStored: () => Promise.resolve(),
  };
  return {
    segmenter,
    finish: (r = { ok: true, value: MASK } as const) => finish(r),
  };
}

function readsAs(photo: ImageBitmap) {
  return (f: File): Promise<Result<Photo, InputError>> =>
    Promise.resolve({
      ok: true,
      value: {
        bitmap: photo,
        width: photo.width,
        height: photo.height,
        name: f.name,
      },
    });
}

const settle = () => vi.waitFor(() => Promise.resolve());

describe('createSession', () => {
  it('closes the photo bitmap once when done', async () => {
    const photo = bitmap();
    const close = vi.spyOn(photo, 'close');
    const control = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(photo),
      loadSegmenter: () => Promise.resolve(control.segmenter),
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    control.finish();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));
    expect(close).toHaveBeenCalledTimes(1);
    expect(session.preview?.width).toBeGreaterThan(0);
  });

  it('closes the preview on clear', async () => {
    const control = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(control.segmenter),
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.preview).not.toBeNull());
    const preview = session.preview;
    session.clear();
    expect(session.photo).toBeNull();
    expect(preview?.width).toBe(0);
  });

  it('discards a late result after clear', async () => {
    const control = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(control.segmenter),
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    session.clear();
    control.finish();
    await settle();
    expect(session.photo).toBeNull();
  });

  it('replaces the first photo with the second without leaking', async () => {
    const first = bitmap();
    const close = vi.spyOn(first, 'close');
    const photos = [first, bitmap()];
    const control = controlledSegmenter();
    const session = createSession({
      readPhoto: (f) => readsAs(photos.shift() ?? bitmap())(f),
      loadSegmenter: () => Promise.resolve(control.segmenter),
    });
    session.add([file('primera.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    session.add([file('segunda.png')], 'normal');
    control.finish();
    await vi.waitFor(() => expect(session.photo?.name).toBe('segunda.png'));
    await vi.waitFor(() => expect(close).toHaveBeenCalledTimes(1));
  });

  it('shows an unexpected error when reading the file throws', async () => {
    const session = createSession({
      readPhoto: () =>
        Promise.reject(new DOMException('gone', 'NotReadableError')),
      loadSegmenter: () => Promise.resolve(null),
    });
    session.add([file('carpeta')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('failed'));
    expect(session.photo?.error).toEqual({ kind: 'unexpected' });
  });

  it('stops the progress ticker when the engine throws', async () => {
    const clear = vi.spyOn(globalThis, 'clearInterval');
    const segmenter: Segmenter = {
      ...controlledSegmenter().segmenter,
      segment: () => {
        throw new Error('el motor se cayó');
      },
    };
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segmenter),
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('failed'));
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });
});
