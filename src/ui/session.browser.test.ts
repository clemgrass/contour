import { describe, expect, it, vi } from 'vitest';
import type {
  Background,
  Composed,
  Composer,
  InputError,
  Photo,
} from '../image';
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

// Un composer que responde cuando el test lo decide, y anota cada pedido.
function controlledComposer() {
  const calls: Background[] = [];
  const waiting: ((value: Composed) => void)[] = [];
  const composer: Composer = {
    compose: (_file, _mask, background) => {
      calls.push(background);
      return new Promise((resolve) => {
        waiting.push((value) => resolve({ ok: true, value }));
      });
    },
    dispose: () => {},
  };
  const answer = () => {
    const preview = bitmap();
    waiting.shift()?.({
      png: new Blob(['png'], { type: 'image/png' }),
      preview,
      width: 60,
      height: 40,
    });
    return preview;
  };
  return { composer, calls, answer };
}

// Responde enseguida: para los tests que no miran la composición.
const instantComposer = (): Composer => ({
  compose: () =>
    Promise.resolve({
      ok: true,
      value: {
        png: new Blob(['png']),
        preview: bitmap(),
        width: 60,
        height: 40,
      },
    }),
  dispose: () => {},
});

describe('createSession', () => {
  it('closes the photo bitmap once when done', async () => {
    const photo = bitmap();
    const close = vi.spyOn(photo, 'close');
    const control = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(photo),
      loadSegmenter: () => Promise.resolve(control.segmenter),
      createComposer: instantComposer,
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
      createComposer: instantComposer,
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
      createComposer: instantComposer,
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
      createComposer: instantComposer,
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
      createComposer: instantComposer,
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
      createComposer: instantComposer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('failed'));
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });

  it('composes before marking the photo done', async () => {
    const segment = controlledSegmenter();
    const compose = controlledComposer();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: () => compose.composer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    expect(compose.calls[0]).toEqual({ kind: 'transparent' });
    expect(session.photo?.status).toBe('processing');
    compose.answer();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));
    expect(session.result?.png.type).toBe('image/png');
  });

  it('recomposes on a new background and keeps the last one', async () => {
    const segment = controlledSegmenter();
    const compose = controlledComposer();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: () => compose.composer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    const first = compose.answer();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));

    const white = { kind: 'color', color: '#ffffff' } as const;
    const black = { kind: 'color', color: '#000000' } as const;
    session.setBackground(white);
    session.setBackground(black);
    expect(session.photo?.background).toEqual(black);
    expect(session.photo?.composing).toBe(true);
    // Uno en curso (blanco) y el último esperando (negro).
    await vi.waitFor(() => expect(compose.calls).toHaveLength(2));
    // Termina el blanco: se descarta porque ya hay otro fondo.
    const stale = compose.answer();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    const last = compose.answer();
    await vi.waitFor(() => expect(session.photo?.composing).toBe(false));
    expect(session.result?.preview).toBe(last);
    expect(stale.width).toBe(0);
    expect(first.width).toBe(0);
  });

  it('knows when there is something unsaved', async () => {
    const segment = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    expect(session.hasUnsaved).toBe(false);
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    expect(session.hasUnsaved).toBe(true);
    segment.finish();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));
    expect(session.hasUnsaved).toBe(true);
    session.markDownloaded();
    expect(session.hasUnsaved).toBe(false);
    // Otro fondo es otro PNG: vuelve a quedar sin descargar.
    session.setBackground({ kind: 'color', color: '#ffffff' });
    expect(session.hasUnsaved).toBe(true);
  });

  it('releases the result on clear', async () => {
    const segment = controlledSegmenter();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(session.result).not.toBeNull());
    const preview = session.result?.preview;
    session.clear();
    expect(session.result).toBeNull();
    expect(preview?.width).toBe(0);
  });

  it('closes the full photo before composing', async () => {
    const photo = bitmap();
    const close = vi.spyOn(photo, 'close');
    const segment = controlledSegmenter();
    const compose = controlledComposer();
    const session = createSession({
      readPhoto: readsAs(photo),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: () => compose.composer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    // El worker decodifica su copia: la del hilo principal ya no hace falta.
    expect(close).toHaveBeenCalledTimes(1);
    compose.answer();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('keeps one composition in flight and only the latest waiting', async () => {
    const segment = controlledSegmenter();
    const compose = controlledComposer();
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: () => compose.composer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    compose.answer();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));

    // Como arrastrar en el selector de color: muchos cambios seguidos.
    for (const color of ['#111111', '#222222', '#333333', '#444444']) {
      session.setBackground({ kind: 'color', color });
    }
    await vi.waitFor(() => expect(compose.calls).toHaveLength(2));
    compose.answer();
    // Solo el último espera: un pedido más, con el último color.
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    expect(compose.calls[2]).toEqual({ kind: 'color', color: '#444444' });
    const last = compose.answer();
    await vi.waitFor(() => expect(session.photo?.composing).toBe(false));
    expect(session.result?.preview).toBe(last);
    expect(compose.calls).toHaveLength(3);
  });

  it('keeps the previous result when a new background fails', async () => {
    const segment = controlledSegmenter();
    let fail = false;
    const composer: Composer = {
      compose: () =>
        Promise.resolve(
          fail
            ? { ok: false, error: { kind: 'unexpected' } }
            : {
                ok: true,
                value: {
                  png: new Blob(['png']),
                  preview: bitmap(),
                  width: 60,
                  height: 40,
                },
              },
        ),
      dispose: () => {},
    };
    const session = createSession({
      readPhoto: readsAs(bitmap()),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: () => composer,
    });
    session.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(session.photo?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(session.photo?.status).toBe('done'));
    const before = session.result;
    fail = true;
    session.setBackground({ kind: 'color', color: '#ffffff' });
    await vi.waitFor(() => expect(session.photo?.composing).toBe(false));
    expect(session.photo?.status).toBe('done');
    expect(session.result).toBe(before);
    expect(session.photo?.background).toEqual({ kind: 'transparent' });
  });
});
