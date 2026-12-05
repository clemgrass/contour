import { describe, expect, it, vi } from 'vitest';
import type {
  Background,
  Composed,
  Composer,
  InputError,
  Photo,
} from '../image';
import type {
  Mask,
  ModelError,
  ModelState,
  PrepareProgress,
  Quality,
  Result,
  Segmenter,
  SegmentError,
} from '../segmentation';
import { queuePosition } from './batch';
import { createBatch, previewSize, type SessionDeps } from './batch.svelte';
import { CRASH_KEY, createCrashMark } from './crash-mark';

// El lote en Chromium real (ADR 0009, docs/specs/2026-11-30-lote.md): cola,
// fondo común, memoria y errores, con dobles propios de readPhoto, Segmenter
// y Composer. Un ImageBitmap cerrado mide 0 × 0.

function bitmap(): ImageBitmap {
  const canvas = new OffscreenCanvas(60, 40);
  canvas.getContext('2d')?.fillRect(0, 0, 60, 40);
  return canvas.transferToImageBitmap();
}

const file = (name: string) => new File([new Uint8Array(4)], name);

// La marca de caída real (#77) sobre un almacenamiento en memoria. Devuelve
// la calidad marcada, o null.
function crashMark() {
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  } as Storage;
  const marked = () => {
    const raw = data.get(CRASH_KEY);
    return raw ? (JSON.parse(raw) as { quality: Quality }).quality : null;
  };
  return { mark: createCrashMark({ storage, events: null }), marked };
}
const MASK: Mask = { width: 1, height: 1, alpha: new Uint8ClampedArray(1) };
const WHITE = { kind: 'color', color: '#ffffff' } as const;
const BLACK = { kind: 'color', color: '#000000' } as const;

// Un segmenter listo que termina cada foto cuando el test lo decide. Anota
// el ancho (que dice qué foto es) y la calidad de cada pedido, en orden.
// Como el motor real, un pedido cancelado resuelve `aborted` y deja de
// esperar; con `ignoreAbort` sigue pendiente, para probar un resultado que
// llega tarde.
function controlledSegmenter({ ignoreAbort = false } = {}) {
  const pending: ((result: Result<Mask, SegmentError>) => void)[] = [];
  const started: number[] = [];
  const qualities: Quality[] = [];
  const segmenter: Segmenter = {
    prepare: () => Promise.resolve({ ok: true, value: undefined }),
    segment: (photo, quality, signal) =>
      new Promise((resolve) => {
        started.push(photo.width);
        qualities.push(quality);
        pending.push(resolve);
        if (ignoreAbort) return;
        signal.addEventListener('abort', () => {
          pending.splice(pending.indexOf(resolve), 1);
          resolve({ ok: false, error: { kind: 'aborted' } });
        });
      }),
    status: () => 'ready',
    release: () => {},
    clearStored: () => Promise.resolve(),
    keepStored: () => {},
    idle: () => Promise.resolve(),
  };
  return {
    segmenter,
    started,
    qualities,
    finish: (result: Result<Mask, SegmentError> = { ok: true, value: MASK }) =>
      pending.shift()?.(result),
  };
}

// Cada foto se lee como un bitmap de ancho distinto, para saber cuál llegó
// al segmenter: a.png mide 61, b.png 62…
function readsByName(bitmaps: Map<string, ImageBitmap> = new Map()) {
  return (f: File): Promise<Result<Photo, InputError>> => {
    const width = 60 + f.name.charCodeAt(0) - 96;
    const canvas = new OffscreenCanvas(width, 40);
    canvas.getContext('2d')?.fillRect(0, 0, width, 40);
    const photo = canvas.transferToImageBitmap();
    bitmaps.set(f.name, photo);
    return Promise.resolve({
      ok: true,
      value: { bitmap: photo, width, height: 40, name: f.name },
    });
  };
}

// Un composer que responde cuando el test lo decide. Anota cada pedido y
// cuántos hay en curso a la vez.
function controlledComposer() {
  const calls: { name: string; background: Background }[] = [];
  const waiting: ((value: Composed) => void)[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const composer: Composer = {
    compose: (f, _mask, background) => {
      calls.push({ name: f.name, background: structuredClone(background) });
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise((resolve) => {
        waiting.push((value) => {
          inFlight -= 1;
          resolve({ ok: true, value });
        });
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
      crc: 0,
    });
    return preview;
  };
  return {
    composer,
    calls,
    answer,
    get maxInFlight() {
      return maxInFlight;
    },
  };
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
        crc: 0,
      },
    }),
  dispose: () => {},
});

function setup(
  composer: () => Composer = instantComposer,
  segment = controlledSegmenter(),
  deps: Partial<SessionDeps> = {},
) {
  const bitmaps = new Map<string, ImageBitmap>();
  const batch = createBatch({
    readPhoto: readsByName(bitmaps),
    loadSegmenter: () => Promise.resolve(segment.segmenter),
    createComposer: composer,
    ...deps,
  });
  const status = (name: string) =>
    batch.items.find((photo) => photo.name === name)?.status;
  const idOf = (name: string) => {
    const photo = batch.items.find((item) => item.name === name);
    if (!photo) throw new Error(`No está ${name}`);
    return photo.id;
  };
  return { batch, segment, bitmaps, status, idOf };
}

// Lleva las fotos a `done` con un composer controlado.
async function finishAll(
  ctx: ReturnType<typeof setup>,
  compose: ReturnType<typeof controlledComposer>,
  names: string[],
) {
  for (const name of names) {
    await vi.waitFor(() => expect(ctx.status(name)).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(compose.calls.at(-1)?.name).toBe(name));
    compose.answer();
    await vi.waitFor(() => expect(ctx.status(name)).toBe('done'));
  }
}

describe('createBatch: queue', () => {
  it('processes photos one at a time in arrival order', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png'), file('c.png')], 'normal');
    expect(ctx.batch.items.map((photo) => photo.name)).toEqual([
      'a.png',
      'b.png',
      'c.png',
    ]);
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(ctx.status('b.png')).toBe('queued');
    expect(ctx.segment.started).toEqual([61]);
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(ctx.status('a.png')).toBe('done');
    expect(ctx.status('c.png')).toBe('queued');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('c.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('c.png')).toBe('done'));
    expect(ctx.segment.started).toEqual([61, 62, 63]);
  });

  it('removing the photo in progress aborts it and moves on', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.remove(ctx.idOf('a.png'));
    expect(ctx.batch.items.map((photo) => photo.name)).toEqual(['b.png']);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
  });

  it('a read error fails only that photo', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    const batch = createBatch({
      readPhoto: (f) =>
        f.name === 'a.png'
          ? Promise.resolve({
              ok: false,
              error: { kind: 'unsupported-type', heic: false },
            })
          : read(f),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[1]?.status).toBe('processing'));
    expect(batch.items[0]?.status).toBe('failed');
    expect(batch.items[0]?.error).toEqual({
      kind: 'unsupported-type',
      heic: false,
    });
  });

  it('an unexpected read error fails only that photo', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    const batch = createBatch({
      readPhoto: (f) =>
        f.name === 'a.png'
          ? Promise.reject(new DOMException('gone', 'NotReadableError'))
          : read(f),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[1]?.status).toBe('processing'));
    expect(batch.items[0]?.error).toEqual({ kind: 'unexpected' });
  });

  it('a removed photo that finishes late is discarded', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    // Se quita justo cuando el worker ya está componiendo su resultado.
    ctx.batch.remove(ctx.idOf('a.png'));
    const late = compose.answer();
    await vi.waitFor(() => expect(late.width).toBe(0));
    expect(ctx.batch.items.map((photo) => photo.name)).toEqual(['b.png']);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
  });

  it('retry puts an unexpected failure back at the end of the queue', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    let broken = true;
    const batch = createBatch({
      readPhoto: (f) =>
        f.name === 'a.png' && broken
          ? Promise.reject(new Error('falló'))
          : read(f),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png'), file('c.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[1]?.status).toBe('processing'));
    broken = false;
    const failed = batch.items[0];
    if (!failed) throw new Error('Sin foto');
    batch.retry(failed.id);
    expect(batch.items.map((photo) => [photo.name, photo.status])).toEqual([
      ['b.png', 'processing'],
      ['c.png', 'queued'],
      ['a.png', 'queued'],
    ]);
    segment.finish();
    await vi.waitFor(() => expect(batch.items[1]?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(batch.items[2]?.status).toBe('processing'));
    expect(segment.started).toEqual([62, 63, 61]);
  });

  it('retry does nothing for a photo that did not fail unexpectedly', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.retry(ctx.idOf('b.png'));
    ctx.batch.retry(ctx.idOf('a.png'));
    expect(ctx.batch.items.map((photo) => photo.status)).toEqual([
      'processing',
      'queued',
    ]);
  });
});

describe('createBatch: memory', () => {
  it('closes the full photo before composing, once', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    const full = ctx.bitmaps.get('a.png');
    const close = vi.spyOn(full as ImageBitmap, 'close');
    ctx.segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    expect(close).toHaveBeenCalledTimes(1);
    compose.answer();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('makes a small thumbnail from the preview', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.batch.items[0]?.thumb).toBeTruthy());
    const { thumb, preview } = ctx.batch.items[0] ?? {};
    expect(Math.max(thumb?.width ?? 0, thumb?.height ?? 0)).toBeLessThanOrEqual(
      80,
    );
    expect(preview?.width).toBeGreaterThan(0);
  });

  it('does not decode queued photos', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png'), file('c.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect([...ctx.bitmaps.keys()]).toEqual(['a.png']);
    expect(ctx.batch.items[1]?.preview).toBeNull();
    expect(ctx.batch.items[1]?.thumb).toBeNull();
  });

  it('removing the last photo empties the batch and frees its bitmaps', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    const { thumb, preview, result } = ctx.batch.items[0] ?? {};
    ctx.batch.setBackground(WHITE);
    ctx.batch.remove(ctx.idOf('a.png'));
    expect(ctx.batch.items).toEqual([]);
    expect(ctx.batch.selectedId).toBeNull();
    expect([thumb?.width, preview?.width, result?.preview.width]).toEqual([
      0, 0, 0,
    ]);
    // Un lote nuevo parte con fondo transparente.
    expect(ctx.batch.background).toEqual({ kind: 'transparent' });
  });

  it('stops the progress ticker when the engine throws', async () => {
    const clear = vi.spyOn(globalThis, 'clearInterval');
    const segmenter: Segmenter = {
      ...controlledSegmenter().segmenter,
      segment: () => {
        throw new Error('el motor se cayó');
      },
    };
    const batch = createBatch({
      readPhoto: readsByName(),
      loadSegmenter: () => Promise.resolve(segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('failed'));
    expect(clear).toHaveBeenCalled();
    clear.mockRestore();
  });
});

describe('createBatch: background', () => {
  it('composes a finishing photo with the batch background', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(1));
    expect(compose.calls[0]?.background).toEqual({ kind: 'transparent' });
    expect(ctx.status('a.png')).toBe('processing');
    compose.answer();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(ctx.batch.items[0]?.result?.png.type).toBe('image/png');
  });

  it('recomposes every ready photo, the open one first, one at a time', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png'), file('b.png'), file('c.png')], 'normal');
    await finishAll(ctx, compose, ['a.png', 'b.png', 'c.png']);
    ctx.batch.select(ctx.idOf('b.png'));
    const before = ctx.batch.items.map((photo) => photo.result?.preview);

    ctx.batch.setBackground(WHITE);
    expect(ctx.batch.items.every((photo) => photo.composing)).toBe(true);
    for (const name of ['b.png', 'a.png', 'c.png']) {
      await vi.waitFor(() => expect(compose.calls.at(-1)?.name).toBe(name));
      expect(compose.calls.at(-1)?.background).toEqual(WHITE);
      compose.answer();
    }
    await vi.waitFor(() =>
      expect(ctx.batch.items.some((photo) => photo.composing)).toBe(false),
    );
    expect(compose.calls).toHaveLength(6);
    expect(compose.maxInFlight).toBe(1);
    // Los resultados anteriores se liberan.
    expect(before.map((preview) => preview?.width)).toEqual([0, 0, 0]);
  });

  it('two quick background changes compose only the last one', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await finishAll(ctx, compose, ['a.png', 'b.png']);

    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    ctx.batch.setBackground(BLACK);
    // El blanco en curso llega tarde: se descarta.
    const stale = compose.answer();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(4));
    compose.answer();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(5));
    compose.answer();
    await vi.waitFor(() =>
      expect(ctx.batch.items.some((photo) => photo.composing)).toBe(false),
    );
    expect(compose.calls.slice(3).map((call) => call.background)).toEqual([
      BLACK,
      BLACK,
    ]);
    expect(stale.width).toBe(0);
  });

  it('a photo that finishes during a recompose uses the current background', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await finishAll(ctx, compose, ['a.png']);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));

    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(compose.calls).toHaveLength(2));
    ctx.segment.finish();
    compose.answer();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    expect(compose.calls[2]).toEqual({ name: 'b.png', background: WHITE });
    compose.answer();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('done'));
    expect(compose.maxInFlight).toBe(1);
  });

  it('a photo added during a recompose is processed with the current background', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png')], 'normal');
    await finishAll(ctx, compose, ['a.png']);

    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(compose.calls).toHaveLength(2));
    ctx.batch.add([file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.segment.finish();
    compose.answer();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    expect(compose.calls[2]).toEqual({ name: 'b.png', background: WHITE });
    compose.answer();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('done'));
  });

  it('keeps the previous result when a new background fails', async () => {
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
                  crc: 0,
                },
              },
        ),
      dispose: () => {},
    };
    const ctx = setup(() => composer);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    const before = ctx.batch.items[0]?.result;
    fail = true;
    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(ctx.batch.items[0]?.composing).toBe(false));
    expect(ctx.status('a.png')).toBe('done');
    expect(ctx.batch.items[0]?.result).toBe(before);
  });
});

describe('createBatch: leaving the page', () => {
  it('hasUnsaved while photos are queued or ready but not downloaded', async () => {
    const ctx = setup();
    expect(ctx.batch.hasUnsaved).toBe(false);
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    expect(ctx.batch.hasUnsaved).toBe(true);
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('done'));
    ctx.batch.markDownloaded(ctx.idOf('a.png'));
    expect(ctx.batch.hasUnsaved).toBe(true);
    ctx.batch.markDownloaded(ctx.idOf('b.png'));
    expect(ctx.batch.hasUnsaved).toBe(false);
    // Otro fondo es otro PNG: vuelven a quedar sin descargar.
    ctx.batch.setBackground(WHITE);
    expect(ctx.batch.hasUnsaved).toBe(true);
  });

  it('failed photos do not count as unsaved', async () => {
    const batch = createBatch({
      readPhoto: () => Promise.reject(new Error('falló')),
      loadSegmenter: () => Promise.resolve(null),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('failed'));
    expect(batch.hasUnsaved).toBe(false);
  });
});

describe('createBatch: selection', () => {
  it('selects a photo and forgets it when removed', () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    ctx.batch.select(ctx.idOf('b.png'));
    expect(ctx.batch.selectedId).toBe(ctx.idOf('b.png'));
    ctx.batch.remove(ctx.idOf('b.png'));
    expect(ctx.batch.selectedId).toBeNull();
    ctx.batch.select(999);
    expect(ctx.batch.selectedId).toBeNull();
  });
});

describe('createBatch: final review', () => {
  it('never decodes two photos at once, even after removing the running one', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    const pending: (() => void)[] = [];
    let active = 0;
    let maxActive = 0;
    const batch = createBatch({
      readPhoto: (f) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        return new Promise((resolve) => {
          pending.push(() => {
            active -= 1;
            resolve(read(f));
          });
        });
      },
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png'), file('c.png')], 'normal');
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    // Quitar la que se decodifica: la siguiente espera a que esa termine.
    const first = batch.items[0];
    if (!first) throw new Error('Sin foto');
    batch.remove(first.id);
    await vi.waitFor(() => Promise.resolve());
    expect(pending).toHaveLength(1);
    pending.shift()?.();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    expect(maxActive).toBe(1);
    pending.shift()?.();
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('processing'));
    expect(batch.items[0]?.name).toBe('b.png');
  });

  it('retry frees the old preview and thumbnail', async () => {
    const segment = controlledSegmenter();
    const batch = createBatch({
      readPhoto: readsByName(),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('processing'));
    segment.finish({
      ok: false,
      error: { kind: 'unexpected' },
    });
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('failed'));
    const { preview, thumb, id } = batch.items[0] ?? {};
    expect(preview?.width).toBeGreaterThan(0);
    batch.retry(id ?? -1);
    expect([preview?.width, thumb?.width]).toEqual([0, 0]);
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('done'));
  });

  it('recomposes again with a background that failed before', async () => {
    let failWhite = true;
    const calls: Background[] = [];
    const composer: Composer = {
      compose: (_file, _mask, background) => {
        calls.push(structuredClone(background));
        const white =
          background.kind === 'color' && background.color === '#ffffff';
        if (white && failWhite) {
          failWhite = false;
          return Promise.resolve({ ok: false, error: { kind: 'unexpected' } });
        }
        return Promise.resolve({
          ok: true,
          value: {
            png: new Blob(['png']),
            preview: bitmap(),
            width: 60,
            height: 40,
            crc: 0,
          },
        });
      },
      dispose: () => {},
    };
    const ctx = setup(() => composer);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    ctx.batch.setBackground(BLACK);
    await vi.waitFor(() =>
      expect(ctx.batch.items[0]?.composedWith).toEqual(BLACK),
    );
    ctx.batch.setBackground(WHITE);
    expect(ctx.batch.items[0]?.composing).toBe(true);
    await vi.waitFor(() =>
      expect(ctx.batch.items[0]?.composedWith).toEqual(WHITE),
    );
    expect(ctx.batch.items[0]?.composing).toBe(false);
  });
});

// #51: máscara vacía y "¿Guardar la calidad?" (ADR 0023, 0024).
describe('createBatch: empty masks and saving the quality', () => {
  it('fails a photo with no-subject when the mask is empty', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error: { kind: 'no-subject' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.items[0]?.error).toEqual({ kind: 'no-subject' });
  });

  it('loads the engine with the saved answer and forwards a new one', async () => {
    const segment = controlledSegmenter();
    const kept: boolean[] = [];
    segment.segmenter.keepStored = (keep) => kept.push(keep);
    const options: unknown[] = [];
    const batch = createBatch({
      readPhoto: readsByName(),
      loadSegmenter: (given) => {
        options.push(given);
        return Promise.resolve(segment.segmenter);
      },
      createComposer: instantComposer,
    });
    batch.setSaveModel(false);
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(options).toMatchObject([{ keep: false }]));
    batch.setSaveModel(true);
    await vi.waitFor(() => expect(kept).toEqual([true]));
  });

  it('tells which quality is downloading', async () => {
    let progress:
      | ((p: { phase: 'download'; loaded: number; total: number }) => void)
      | undefined;
    const segment = controlledSegmenter();
    segment.segmenter.status = () => 'absent';
    segment.segmenter.prepare = (_quality, onProgress) => {
      progress = onProgress;
      return new Promise(() => {});
    };
    const batch = createBatch({
      readPhoto: readsByName(),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    expect(batch.downloadingQuality).toBeNull();
    batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(progress).toBeDefined());
    progress?.({ phase: 'download', loaded: 1, total: 10 });
    await vi.waitFor(() => expect(batch.downloadingQuality).toBe('detail'));
  });

  // Revisión final: otra pestaña pudo responder "Guardar" después de que
  // esta leyó la respuesta. Al cargar el motor se lee de nuevo.
  it('reads the saved answer again when loading the engine', async () => {
    localStorage.setItem('contour:save-model', 'yes');
    try {
      const segment = controlledSegmenter();
      const options: unknown[] = [];
      const batch = createBatch({
        readPhoto: readsByName(),
        loadSegmenter: (given) => {
          options.push(given);
          return Promise.resolve(segment.segmenter);
        },
        createComposer: instantComposer,
      });
      batch.setSaveModel(null);
      batch.add([file('a.png')], 'normal');
      await vi.waitFor(() => expect(options).toMatchObject([{ keep: true }]));
    } finally {
      localStorage.removeItem('contour:save-model');
    }
  });
});

// Cambiar la calidad con fotos cargadas y "Rehacer con…"
// (docs/specs/2026-12-02-cambiar-calidad.md).
describe('createBatch: quality', () => {
  const qualityOf = (ctx: ReturnType<typeof setup>, name: string) =>
    ctx.batch.items.find((photo) => photo.name === name)?.quality;

  async function done(ctx: ReturnType<typeof setup>, name: string) {
    await vi.waitFor(() => expect(ctx.status(name)).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status(name)).toBe('done'));
  }

  it('setQuality rewrites queued photos only', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'fast');
    await done(ctx, 'a.png');
    ctx.batch.add([file('b.png'), file('c.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    expect(qualityOf(ctx, 'a.png')).toBe('fast');
    expect(qualityOf(ctx, 'b.png')).toBe('normal');
    expect(qualityOf(ctx, 'c.png')).toBe('normal');
    expect(ctx.status('a.png')).toBe('done');
  });

  it('restarts the photo in progress with the new quality', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    // Vuelve a empezar primera: toma el turno de nuevo y b sigue esperando.
    expect(ctx.status('a.png')).toBe('opening');
    expect(queuePosition(ctx.batch.items, ctx.idOf('b.png'))).toBe(1);
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61, 61]));
    expect(ctx.segment.qualities).toEqual(['fast', 'normal']);
    await done(ctx, 'a.png');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(ctx.segment.qualities).toEqual(['fast', 'normal', 'normal']);
  });

  it('discards the result of the restarted run when it arrives late', async () => {
    const ctx = setup(
      instantComposer,
      controlledSegmenter({ ignoreAbort: true }),
    );
    ctx.batch.add([file('a.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    await vi.waitFor(() => expect(ctx.segment.qualities).toHaveLength(2));
    // El resultado de Rápido llega después de cambiar a Normal: no vale.
    ctx.segment.finish();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(ctx.status('a.png')).toBe('processing');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
  });

  // El `finally` de la ejecución cancelada no debe borrar el controller de
  // la nueva: si no, quitar la foto ya no cancela su pedido al motor.
  it('removing a restarted photo still aborts its new run', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61, 61]));
    ctx.batch.remove(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    // Si el pedido de a siguiera pendiente, esto lo terminaría a él.
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('done'));
  });

  it('keeps the photo in progress when the quality is the same', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('fast');
    expect(ctx.status('a.png')).toBe('processing');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(ctx.segment.qualities).toEqual(['fast']);
  });

  it('restarts once while the photo is still decoding', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    const pending: (() => void)[] = [];
    let active = 0;
    let maxActive = 0;
    const batch = createBatch({
      readPhoto: (f) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        return new Promise((resolve) => {
          pending.push(() => {
            active -= 1;
            resolve(read(f));
          });
        });
      },
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png')], 'fast');
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    batch.setQuality('normal');
    pending.shift()?.();
    await vi.waitFor(() => expect(pending).toHaveLength(1));
    pending.shift()?.();
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('processing'));
    expect(batch.items[0]?.name).toBe('a.png');
    expect(segment.qualities).toEqual(['normal']);
    expect(maxActive).toBe(1);
  });

  it('the last of two quick changes wins', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    ctx.batch.setQuality('fast');
    await vi.waitFor(() => expect(ctx.segment.qualities).toHaveLength(2));
    expect(ctx.segment.qualities).toEqual(['detail', 'fast']);
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(qualityOf(ctx, 'a.png')).toBe('fast');
  });

  it('redo moves a done photo to the end with its own quality', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'fast');
    await done(ctx, 'a.png');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    const old = ctx.batch.items[0]?.result?.preview;
    expect(old?.width).toBeGreaterThan(0);
    ctx.batch.redo(ctx.idOf('a.png'), 'normal');
    expect(ctx.batch.items.map((photo) => [photo.name, photo.status])).toEqual([
      ['b.png', 'processing'],
      ['a.png', 'queued'],
    ]);
    const redone = ctx.batch.items[1];
    expect(redone?.quality).toBe('normal');
    expect(redone?.result).toBeNull();
    expect(old?.width).toBe(0);
    await done(ctx, 'b.png');
    await done(ctx, 'a.png');
    expect(ctx.segment.qualities).toEqual(['fast', 'fast', 'normal']);
  });

  // Revisión final: los MB de la descarga anterior no se muestran en el paso
  // de descarga de la calidad nueva.
  it('redo forgets the previous download progress', async () => {
    const ctx = setup();
    ctx.segment.segmenter.status = () => 'absent';
    ctx.segment.segmenter.prepare = (_quality, onProgress) => {
      onProgress({ phase: 'download', loaded: 24, total: 24 });
      return Promise.resolve({ ok: true, value: undefined });
    };
    ctx.batch.add([file('a.png')], 'fast');
    await done(ctx, 'a.png');
    expect(ctx.batch.items[0]?.download).toMatchObject({
      loaded: 24,
      total: 24,
    });
    ctx.batch.redo(ctx.idOf('a.png'), 'detail');
    expect(ctx.batch.items[0]?.download).toBeUndefined();
  });

  // Decisión del usuario (2026-12-02): la calidad elegida al rehacer manda.
  it('the chip does not change a redone photo still in the queue', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'fast');
    await done(ctx, 'a.png');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.batch.redo(ctx.idOf('a.png'), 'detail');
    ctx.batch.setQuality('normal');
    expect(qualityOf(ctx, 'a.png')).toBe('detail');
    expect(qualityOf(ctx, 'b.png')).toBe('normal');
  });

  it('the chip does not restart a redone photo in progress', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'fast');
    await done(ctx, 'a.png');
    ctx.batch.redo(ctx.idOf('a.png'), 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    expect(ctx.status('a.png')).toBe('processing');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(ctx.segment.qualities).toEqual(['fast', 'detail']);
  });

  it('redo keeps the batch background', async () => {
    const compose = controlledComposer();
    const ctx = setup(() => compose.composer);
    ctx.batch.add([file('a.png')], 'fast');
    await finishAll(ctx, compose, ['a.png']);
    ctx.batch.setBackground(WHITE);
    await vi.waitFor(() => expect(compose.calls).toHaveLength(2));
    compose.answer();
    ctx.batch.redo(ctx.idOf('a.png'), 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(compose.calls).toHaveLength(3));
    compose.answer();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(compose.calls[2]?.background).toEqual(WHITE);
  });

  it('redo takes a photo without a subject back to the queue', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error: { kind: 'no-subject' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    ctx.batch.redo(ctx.idOf('a.png'), 'fast');
    expect(ctx.batch.items[0]?.error).toBeUndefined();
    expect(qualityOf(ctx, 'a.png')).toBe('fast');
    await done(ctx, 'a.png');
  });

  it('redo ignores the same quality, unknown ids and other errors', async () => {
    const segment = controlledSegmenter();
    const read = readsByName();
    const batch = createBatch({
      readPhoto: (f) =>
        f.name === 'b.png'
          ? Promise.resolve({ ok: false, error: { kind: 'decode-failed' } })
          : read(f),
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png'), file('b.png')], 'fast');
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('processing'));
    segment.finish();
    await vi.waitFor(() => expect(batch.items[1]?.status).toBe('failed'));
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('done'));
    const [a, b] = batch.items;
    batch.redo(a?.id ?? -1, 'fast');
    batch.redo(999, 'normal');
    batch.redo(b?.id ?? -1, 'normal');
    expect(batch.items.map((photo) => [photo.name, photo.status])).toEqual([
      ['a.png', 'done'],
      ['b.png', 'failed'],
    ]);
  });
});

// Errores reales del motor (#52, docs/specs/2026-12-02-errores-motor.md).
describe('createBatch: engine errors', () => {
  // Deja que la cola avance lo que pueda, para ver que algo no empezó.
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  // La calidad falta y `prepare` responde, en orden, estos resultados; después,
  // `ok`.
  function preparing(results: Result<void, ModelError>[]) {
    const segment = controlledSegmenter();
    let ready = false;
    segment.segmenter.status = () => (ready ? 'ready' : 'absent');
    segment.segmenter.prepare = () => {
      const next = results.shift() ?? { ok: true, value: undefined };
      if (next.ok) ready = true;
      return Promise.resolve(next);
    };
    return segment;
  }

  const errorOf = (ctx: ReturnType<typeof setup>, name: string) =>
    ctx.batch.items.find((photo) => photo.name === name)?.error;

  async function pausedBy(kind: ModelError['kind'], deps = {}) {
    const ctx = setup(
      instantComposer,
      preparing([{ ok: false, error: { kind } }]),
      deps,
    );
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    return ctx;
  }

  it('a quality error pauses the queue', async () => {
    const ctx = await pausedBy('download-failed');
    expect(errorOf(ctx, 'a.png')).toEqual({ kind: 'download-failed' });
    expect(ctx.batch.paused).toBe(true);
    await settle();
    expect(ctx.status('b.png')).toBe('queued');
    expect(ctx.segment.started).toEqual([]);
  });

  it('retry resumes the queue with the photo in its place', async () => {
    const ctx = await pausedBy('integrity-failed');
    ctx.batch.retry(ctx.idOf('a.png'));
    expect(ctx.batch.paused).toBe(false);
    // En su lugar: toma el turno antes que b (desde el 52b, en `opening`).
    expect(ctx.status('a.png')).toBe('opening');
    expect(queuePosition(ctx.batch.items, ctx.idOf('b.png'))).toBe(1);
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61]));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61, 62]));
  });

  it('online resumes an offline pause', async () => {
    const ctx = await pausedBy('offline');
    ctx.batch.reconnected();
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61]));
    expect(ctx.batch.paused).toBe(false);
  });

  // En pausa no se escribe nada: el bloqueo del lote se suelta, y se pide de
  // nuevo al reanudar (#76).
  it('lets go of the batch lock while paused and asks again on resume', async () => {
    const lock = { acquire: vi.fn(() => Promise.resolve()), release: vi.fn() };
    const ctx = await pausedBy('offline', { batchLock: lock });
    await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
    const asked = lock.acquire.mock.calls.length;
    ctx.batch.reconnected();
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61]));
    expect(lock.acquire.mock.calls.length).toBeGreaterThan(asked);
  });

  it('leaves no crash mark while paused', async () => {
    const { mark, marked } = crashMark();
    await pausedBy('offline', { crashMark: mark });
    expect(marked()).toBeNull();
  });

  it('online does not resume a download-failed pause', async () => {
    const ctx = await pausedBy('download-failed');
    ctx.batch.reconnected();
    await settle();
    expect(ctx.batch.paused).toBe(true);
    expect(ctx.status('a.png')).toBe('failed');
    expect(ctx.segment.started).toEqual([]);
  });

  it('online does nothing without a pause', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.reconnected();
    await settle();
    expect(ctx.segment.started).toEqual([61]);
    expect(ctx.status('a.png')).toBe('processing');
  });

  it('removing the failed photo resumes the queue', async () => {
    const ctx = await pausedBy('download-failed');
    ctx.batch.remove(ctx.idOf('a.png'));
    expect(ctx.batch.paused).toBe(false);
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([62]));
  });

  it('changing the quality resumes the queue', async () => {
    const ctx = await pausedBy('download-failed');
    ctx.batch.setQuality('fast');
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([62]));
    expect(ctx.segment.qualities).toEqual(['fast']);
    expect(ctx.status('a.png')).toBe('failed');
  });

  it('photos added while paused wait', async () => {
    const ctx = await pausedBy('offline');
    ctx.batch.add([file('c.png')], 'normal');
    await settle();
    expect(ctx.status('c.png')).toBe('queued');
    expect(ctx.segment.started).toEqual([]);
  });

  it('out-of-memory fails only that photo', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error: { kind: 'out-of-memory' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(errorOf(ctx, 'a.png')).toEqual({
      kind: 'out-of-memory',
      quality: 'normal',
    });
    expect(ctx.batch.paused).toBe(false);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
  });

  // Decisión del usuario (revisión final): sin memoria al cargar la calidad
  // es de la calidad, no de la foto.
  it('out-of-memory while preparing pauses the queue', async () => {
    const ctx = await pausedBy('out-of-memory');
    expect(errorOf(ctx, 'a.png')).toEqual({
      kind: 'out-of-memory',
      quality: 'normal',
      loading: true,
    });
    expect(ctx.batch.paused).toBe(true);
    await settle();
    expect(ctx.status('b.png')).toBe('queued');
  });

  it('retry after out-of-memory while preparing resumes in place', async () => {
    const ctx = await pausedBy('out-of-memory');
    ctx.batch.retry(ctx.idOf('a.png'));
    expect(ctx.batch.paused).toBe(false);
    // En su lugar: toma el turno antes que b (desde el 52b, en `opening`).
    expect(ctx.status('a.png')).toBe('opening');
    expect(queuePosition(ctx.batch.items, ctx.idOf('b.png'))).toBe(1);
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([61]));
  });

  it('redo with fast after out-of-memory while preparing resumes', async () => {
    const ctx = await pausedBy('out-of-memory');
    ctx.batch.redo(ctx.idOf('a.png'), 'fast');
    expect(ctx.batch.paused).toBe(false);
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([62]));
  });

  // Decisión del usuario (revisión final): la foto fallida por la calidad
  // sigue al chip, y su Reintentar usa la calidad nueva.
  it('a photo failed by the quality follows the chip', async () => {
    const ctx = await pausedBy('offline');
    ctx.batch.setQuality('fast');
    const a = ctx.batch.items.find((photo) => photo.name === 'a.png');
    expect(a?.quality).toBe('fast');
    expect(a?.error).toEqual({ kind: 'offline' });
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([62]));
    ctx.segment.finish();
    ctx.batch.retry(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([62, 61]));
    expect(ctx.segment.qualities).toEqual(['fast', 'fast']);
  });

  it('out-of-memory while preparing follows the chip with its message', async () => {
    const ctx = await pausedBy('out-of-memory');
    ctx.batch.setQuality('fast');
    expect(errorOf(ctx, 'a.png')).toEqual({
      kind: 'out-of-memory',
      quality: 'fast',
      loading: true,
    });
  });

  it('a photo that failed while processing does not follow the chip', async () => {
    const ctx = await outOfMemory();
    ctx.batch.setQuality('fast');
    const a = ctx.batch.items.find((photo) => photo.name === 'a.png');
    expect(a?.quality).toBe('normal');
  });

  async function outOfMemory() {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error: { kind: 'out-of-memory' } });
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    return ctx;
  }

  it('redo with fast after out-of-memory goes to the end', async () => {
    const ctx = await outOfMemory();
    ctx.batch.redo(ctx.idOf('a.png'), 'fast');
    expect(ctx.status('a.png')).toBe('queued');
    expect(ctx.batch.items.at(-1)?.name).toBe('a.png');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.segment.qualities.at(-1)).toBe('fast'));
  });

  it('retry after out-of-memory goes to the end', async () => {
    const ctx = await outOfMemory();
    ctx.batch.retry(ctx.idOf('a.png'));
    expect(ctx.status('a.png')).toBe('queued');
    expect(ctx.batch.items.at(-1)?.name).toBe('a.png');
  });

  it('a failed loadSegmenter is tried again with the next photo', async () => {
    const segment = controlledSegmenter();
    let calls = 0;
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: () =>
        ++calls === 1
          ? Promise.reject(new Error('import'))
          : Promise.resolve(segment.segmenter),
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(errorOf(ctx, 'a.png')).toEqual({ kind: 'unexpected' });
    expect(ctx.batch.paused).toBe(false);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(calls).toBe(2);
  });

  it('a failed loadSegmenter while offline pauses as offline', async () => {
    const ctx = setup(instantComposer, controlledSegmenter(), {
      loadSegmenter: () => Promise.resolve(null),
      online: () => false,
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(errorOf(ctx, 'a.png')).toEqual({ kind: 'offline' });
    expect(ctx.batch.paused).toBe(true);
  });

  it('onStorageFull sets storageFull', async () => {
    const segment = controlledSegmenter();
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: (options) => {
        options.onStorageFull?.();
        return Promise.resolve(segment.segmenter);
      },
    });
    expect(ctx.batch.storageFull).toBe(false);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.batch.storageFull).toBe(true));
  });

  // Menores de la revisión final del 52a.
  it('a load that fails after its photo was removed is not kept', async () => {
    const segment = controlledSegmenter();
    let calls = 0;
    let reject: (error: Error) => void = () => {};
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: () =>
        ++calls === 1
          ? new Promise((_, no) => (reject = no))
          : Promise.resolve(segment.segmenter),
    });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(calls).toBe(1));
    ctx.batch.remove(ctx.idOf('a.png'));
    reject(new Error('import'));
    await settle();
    ctx.batch.add([file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(calls).toBe(2);
  });

  it('keeps the last engine load error for the diagnosis', async () => {
    const error = new Error('import');
    const ctx = setup(instantComposer, controlledSegmenter(), {
      loadSegmenter: () => Promise.reject(error),
    });
    expect(ctx.batch.lastEngineError).toBeNull();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.lastEngineError).toBe(error);
  });

  it('a batch does not listen to window events by itself', async () => {
    const ctx = await pausedBy('offline');
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(ctx.batch.paused).toBe(true);
    expect(ctx.status('a.png')).toBe('failed');
  });

  it('a paused quality does not hold photos of another quality', async () => {
    const ctx = await pausedBy('offline');
    ctx.batch.add([file('c.png')], 'fast');
    await vi.waitFor(() => expect(ctx.segment.started).toEqual([63]));
    expect(ctx.status('b.png')).toBe('queued');
  });

  it('a queued photo knows why it is paused', async () => {
    const ctx = await pausedBy('offline');
    const photo = (name: string) => {
      const found = ctx.batch.items.find((item) => item.name === name);
      if (!found) throw new Error(`No está ${name}`);
      return found;
    };
    expect(ctx.batch.pauseOf(photo('b.png'))).toEqual({ kind: 'offline' });
    // La fallida no está en pausa: tiene su error y su Reintentar.
    expect(ctx.batch.pauseOf(photo('a.png'))).toBeNull();
    ctx.batch.retry(ctx.idOf('a.png'));
    expect(ctx.batch.pauseOf(photo('b.png'))).toBeNull();
  });

  it('reconnecting resumes every quality paused offline', async () => {
    const offline = { ok: false, error: { kind: 'offline' } } as const;
    const ctx = setup(instantComposer, preparing([offline, offline]));
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    ctx.batch.add([file('c.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('c.png')).toBe('failed'));
    ctx.batch.reconnected();
    expect(ctx.batch.paused).toBe(false);
    expect(ctx.status('a.png')).not.toBe('failed');
    expect(ctx.status('c.png')).not.toBe('failed');
  });
});

// Progreso del motor (52b, docs/specs/2026-12-02-progreso-motor.md).
describe('createBatch: progress', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  const photoOf = (ctx: ReturnType<typeof setup>, name: string) => {
    const found = ctx.batch.items.find((item) => item.name === name);
    if (!found) throw new Error(`No está ${name}`);
    return found;
  };
  // Un reloj que el test mueve: `now` en ms.
  function timed(deps: Partial<SessionDeps> = {}) {
    const clock = { now: 0 };
    const ctx = setup(instantComposer, controlledSegmenter(), {
      now: () => clock.now,
      ...deps,
    });
    return { ...ctx, clock };
  }
  // Una foto de `seconds` segundos hasta `done`.
  async function measure(
    ctx: ReturnType<typeof timed>,
    name: string,
    seconds: number,
  ) {
    await vi.waitFor(() => expect(ctx.status(name)).toBe('processing'));
    ctx.clock.now += seconds * 1000;
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status(name)).toBe('done'));
  }

  it('the photo whose turn it is opens first', () => {
    const ctx = setup();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    expect(ctx.status('a.png')).toBe('opening');
    expect(ctx.status('b.png')).toBe('queued');
    expect(queuePosition(ctx.batch.items, ctx.idOf('b.png'))).toBe(1);
  });

  it('stays opening while the engine loads', async () => {
    const ctx = setup(instantComposer, controlledSegmenter(), {
      loadSegmenter: () => new Promise(() => {}),
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await settle();
    expect(ctx.status('a.png')).toBe('opening');
    expect(ctx.status('b.png')).toBe('queued');
    expect(ctx.batch.hasUnsaved).toBe(true);
  });

  it('removing an opening photo starts the next', async () => {
    const ctx = setup(instantComposer, controlledSegmenter(), {
      loadSegmenter: () => new Promise(() => {}),
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await settle();
    ctx.batch.remove(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('opening'));
  });

  it('changing the quality restarts an opening photo', async () => {
    const segment = controlledSegmenter();
    let load: (engine: Segmenter) => void = () => {};
    const loading = new Promise<Segmenter>((resolve) => (load = resolve));
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: () => loading,
    });
    ctx.batch.add([file('a.png')], 'normal');
    await settle();
    ctx.batch.setQuality('fast');
    load(segment.segmenter);
    await vi.waitFor(() => expect(segment.qualities).toEqual(['fast']));
  });

  // Review Focus 1: nunca queda atascada en `opening`.
  it('a photo that cannot be read while opening fails and the queue goes on', async () => {
    const reads = readsByName();
    const ctx = setup(instantComposer, controlledSegmenter(), {
      readPhoto: (f) =>
        f.name === 'a.png'
          ? Promise.resolve({ ok: false, error: { kind: 'decode-failed' } })
          : reads(f),
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
  });

  it('measures removing the background', async () => {
    const ctx = timed();
    expect(ctx.batch.measured).toEqual({});
    ctx.batch.add([file('a.png')], 'normal');
    await measure(ctx, 'a.png', 6);
    expect(ctx.batch.measured).toEqual({ normal: 6 });
  });

  it('averages per quality', async () => {
    const ctx = timed();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await measure(ctx, 'a.png', 2);
    await measure(ctx, 'b.png', 4);
    expect(ctx.batch.measured).toEqual({ normal: 3 });
  });

  it('a failed photo is not measured', async () => {
    const ctx = timed();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.clock.now += 5000;
    ctx.segment.finish({ ok: false, error: { kind: 'no-subject' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.measured).toEqual({});
  });

  // Review Focus 2.
  it('a photo restarted by the quality change is not measured', async () => {
    const ctx = timed();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.clock.now += 5000;
    ctx.batch.setQuality('fast');
    await measure(ctx, 'a.png', 1);
    expect(ctx.batch.measured.normal).toBeUndefined();
    expect(ctx.batch.measured.fast).toBe(1);
  });

  // Menor de la revisión final: con la pestaña oculta el celular congela la
  // página, y ese tiempo no es del equipo.
  it('a photo while the page was hidden is not measured', async () => {
    let hide = () => {};
    const ctx = timed({ onHidden: (listener) => (hide = listener) });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    hide();
    ctx.clock.now += 300_000;
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(ctx.batch.measured).toEqual({});
    await measure(ctx, 'b.png', 4);
    expect(ctx.batch.measured).toEqual({ normal: 4 });
  });

  // Review Focus 5.
  it('measures with the photo quality', async () => {
    const ctx = timed();
    ctx.batch.add([file('a.png')], 'normal');
    await measure(ctx, 'a.png', 2);
    ctx.batch.redo(ctx.idOf('a.png'), 'fast');
    await measure(ctx, 'a.png', 3);
    expect(ctx.batch.measured).toEqual({ normal: 2, fast: 3 });
  });

  it('the bar uses the measured time', async () => {
    const ctx = timed();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await measure(ctx, 'a.png', 2);
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.clock.now += 1000;
    await vi.waitFor(() =>
      expect(photoOf(ctx, 'b.png').fraction).toBeCloseTo(0.5, 1),
    );
  });
});

// Preparar antes (52b, docs/specs/2026-12-02-progreso-motor.md).
describe('createBatch: warm up', () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
  // Un motor con la calidad en `state`. `prepare` cuenta las llamadas y
  // queda pendiente hasta que el test lo resuelve.
  function stored(state: ModelState = 'stored') {
    const segment = controlledSegmenter();
    const calls: Quality[] = [];
    const signals: AbortSignal[] = [];
    const progress: ((progress: PrepareProgress) => void)[] = [];
    const answers: ((result: Result<void, ModelError>) => void)[] = [];
    // Un estado por calidad: preparar una no cambia las otras.
    const states = new Map<Quality, ModelState>();
    segment.segmenter.status = (quality) => states.get(quality) ?? state;
    segment.segmenter.prepare = (quality, onProgress, signal) => {
      calls.push(quality);
      signals.push(signal);
      progress.push(onProgress);
      states.set(quality, 'assembling');
      return new Promise((resolve) =>
        answers.push((result) => {
          // Como el motor: un fallo deja la calidad guardada.
          states.set(quality, result.ok ? 'ready' : state);
          resolve(result);
        }),
      );
    };
    let loads = 0;
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: () => {
        loads++;
        return Promise.resolve(segment.segmenter);
      },
    });
    return {
      ...ctx,
      calls,
      signals,
      progress,
      loads: () => loads,
      answer: (result: Result<void, ModelError>) => answers.shift()?.(result),
    };
  }

  // Review Focus 4.
  it('warmUp prepares a stored quality once', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    ctx.batch.warmUp('normal');
    await settle();
    expect(ctx.loads()).toBe(1);
    expect(ctx.calls).toEqual(['normal']);
  });

  it('warmUp does not download an absent quality', async () => {
    const ctx = stored('absent');
    ctx.batch.warmUp('normal');
    await settle();
    expect(ctx.loads()).toBe(1);
    expect(ctx.calls).toEqual([]);
  });

  it('a photo after warmUp skips the download step', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('waiting-model'));
    const photo = ctx.batch.items[0];
    expect(photo?.steps).toEqual(['prepare', 'segment', 'ready']);
    expect(ctx.loads()).toBe(1);
  });

  // Review Focus 3.
  it('a failed warmUp shows nothing', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.answer({ ok: false, error: { kind: 'offline' } });
    await settle();
    expect(ctx.batch.paused).toBe(false);
    expect(ctx.batch.storageFull).toBe(false);
    expect(ctx.batch.items).toEqual([]);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.calls).toEqual(['normal', 'normal']));
    ctx.answer({ ok: false, error: { kind: 'offline' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.items[0]?.error).toEqual({ kind: 'offline' });
  });

  // Revisión final del 52b, hallazgo 3: no saca la sesión de la foto en
  // curso ni se suma a la memoria de su inferencia.
  it('warmUp does nothing while a photo runs', async () => {
    const ctx = stored();
    ctx.batch.add([file('a.png')], 'fast');
    await vi.waitFor(() => expect(ctx.calls).toEqual(['fast']));
    ctx.batch.warmUp('normal');
    await settle();
    expect(ctx.calls).toEqual(['fast']);
  });

  // Hallazgo 3: no repite el armado que se quedó sin memoria.
  it('warmUp skips a paused quality', async () => {
    const ctx = stored();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.calls).toEqual(['normal']));
    ctx.answer({ ok: false, error: { kind: 'out-of-memory' } });
    await vi.waitFor(() => expect(ctx.batch.paused).toBe(true));
    ctx.batch.warmUp('normal');
    await settle();
    expect(ctx.calls).toEqual(['normal']);
  });

  // Hallazgo 2: cambiar el chip deja de armar la calidad anterior.
  it('changing the chip stops the warm-up of the other quality', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.batch.setQuality('normal');
    expect(ctx.signals[0]?.aborted).toBe(false);
    ctx.batch.setQuality('fast');
    expect(ctx.signals[0]?.aborted).toBe(true);
  });

  // Hallazgo 2: cancelar la última foto de esa calidad corta el armado.
  it('removing the last photo of the warmed quality stops the warm-up', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.calls).toHaveLength(2));
    const [a, b] = ctx.batch.items;
    ctx.batch.remove(a?.id ?? -1);
    // Todavía la espera b.
    expect(ctx.signals[0]?.aborted).toBe(false);
    ctx.batch.remove(b?.id ?? -1);
    expect(ctx.signals[0]?.aborted).toBe(true);
  });

  // Hallazgo 4: un estado `stored` viejo no baja 73 MB sin que nadie lo vea.
  it('the warm-up stops if the engine starts a download', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.progress[0]?.({ phase: 'assemble' });
    expect(ctx.signals[0]?.aborted).toBe(false);
    ctx.progress[0]?.({ phase: 'download', loaded: 0, total: 10 });
    expect(ctx.signals[0]?.aborted).toBe(true);
  });

  // Menor de la revisión final: el armado ya va avanzado, no en cero.
  it('a photo that joins a warm-up shows it under way', async () => {
    const ctx = stored();
    ctx.batch.warmUp('normal');
    await settle();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('waiting-model'));
    expect(ctx.batch.items[0]?.step).toBe('prepare');
    expect(ctx.batch.items[0]?.fraction).toBe(0.5);
  });

  it('a failed engine load in warmUp is tried again', async () => {
    const segment = controlledSegmenter();
    let loads = 0;
    const ctx = setup(instantComposer, segment, {
      loadSegmenter: () =>
        ++loads === 1
          ? Promise.reject(new Error('import'))
          : Promise.resolve(segment.segmenter),
    });
    ctx.batch.warmUp('normal');
    await settle();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(loads).toBe(2);
  });
});

// El bloqueo del lote (#76): la página de privacidad no borra mientras hay
// fotos por procesar, y un lote no empieza a mitad de un borrado.
describe('createBatch: batch lock', () => {
  function controlledLock() {
    let grant = () => {};
    const lock = {
      acquire: vi.fn(
        () => new Promise<void>((resolve) => (grant = () => resolve())),
      ),
      release: vi.fn(),
    };
    return { lock, grant: () => grant() };
  }

  it('waits for the lock before processing', async () => {
    const { lock, grant } = controlledLock();
    const ctx = setup(undefined, undefined, { batchLock: lock });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(lock.acquire).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ctx.segment.started).toEqual([]);
    grant();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
  });

  it('lets go once nothing is left to process', async () => {
    const { lock } = controlledLock();
    lock.acquire.mockImplementation(() => Promise.resolve());
    const ctx = setup(undefined, undefined, { batchLock: lock });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(lock.release).not.toHaveBeenCalled();
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(lock.release).not.toHaveBeenCalled();
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('done'));
    await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
  });

  // Con el bloqueo, arrancar espera un paso: dos cambios de calidad seguidos
  // no pueden procesar dos veces la misma foto.
  it('the last of two quick changes still wins with the lock', async () => {
    const { lock } = controlledLock();
    lock.acquire.mockImplementation(() => Promise.resolve());
    const ctx = setup(undefined, undefined, { batchLock: lock });
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('normal');
    ctx.batch.setQuality('fast');
    await vi.waitFor(() => expect(ctx.segment.qualities).toHaveLength(2));
    expect(ctx.segment.qualities).toEqual(['detail', 'fast']);
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
  });

  it('lets go when the photos are removed', async () => {
    const { lock } = controlledLock();
    lock.acquire.mockImplementation(() => Promise.resolve());
    const ctx = setup(undefined, undefined, { batchLock: lock });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.remove(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(lock.release).toHaveBeenCalled());
  });
});

// Otra pestaña borró lo guardado (#76): esta deja de guardar y libera el
// modelo, sin cargar el motor si nunca lo cargó.
describe('createBatch: forgetStored', () => {
  it('stops saving and clears the engine it already has', async () => {
    const segment = controlledSegmenter();
    const keepStored = vi.spyOn(segment.segmenter, 'keepStored');
    const clearStored = vi.spyOn(segment.segmenter, 'clearStored');
    const ctx = setup(undefined, segment);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.forgetStored();
    await vi.waitFor(() => expect(clearStored).toHaveBeenCalledTimes(1));
    expect(keepStored).toHaveBeenCalledWith(false);
  });

  it('does not load the engine just to forget', async () => {
    const loadSegmenter = vi.fn(() => Promise.resolve(null));
    const ctx = setup(undefined, undefined, { loadSegmenter });
    ctx.batch.forgetStored();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(loadSegmenter).not.toHaveBeenCalled();
  });
});

// La marca de caída (#77): está mientras se procesa una foto y se va por
// cualquier salida.
describe('createBatch: crash mark', () => {
  it('marks the photo in progress and clears it when done', async () => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(marked()).toBe('detail');
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(marked()).toBeNull();
  });

  it.each([
    ['out-of-memory', { kind: 'out-of-memory' }],
    ['unexpected', { kind: 'unexpected' }],
  ] as const)('clears it when the photo fails with %s', async (_, error) => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(marked()).toBeNull();
  });

  it('clears it when the photo in progress is removed', async () => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.remove(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(marked()).toBeNull());
  });

  it('keeps the new quality when the quality changes mid-photo', async () => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('fast');
    await vi.waitFor(() => expect(ctx.segment.qualities).toHaveLength(2));
    // La vuelta vieja termina después: no borra la marca nueva.
    await vi.waitFor(() => expect(marked()).toBe('fast'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(marked()).toBeNull();
  });

  // ORT no se corta a mitad: una inferencia abortada sigue en el worker. La
  // marca se queda, con la calidad más pesada, hasta que el motor quede
  // libre (revisión del #77).
  function busyEngine() {
    const segment = controlledSegmenter();
    let free = () => {};
    segment.segmenter.idle = () =>
      new Promise<void>((resolve) => (free = resolve));
    return { segment, free: () => free() };
  }

  it('keeps the mark until the engine is idle after removing the photo', async () => {
    const { mark, marked } = crashMark();
    const { segment, free } = busyEngine();
    const ctx = setup(undefined, segment, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.remove(ctx.idOf('a.png'));
    // `process` cierra el bitmap al salir.
    await vi.waitFor(() => expect(ctx.bitmaps.get('a.png')?.width).toBe(0));
    await Promise.resolve();
    expect(marked()).toBe('detail');
    free();
    await vi.waitFor(() => expect(marked()).toBeNull());
  });

  it('keeps the heavier quality while its inference finishes', async () => {
    const { mark, marked } = crashMark();
    const { segment, free } = busyEngine();
    const ctx = setup(undefined, segment, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'detail');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.setQuality('fast');
    await vi.waitFor(() => expect(ctx.segment.qualities).toHaveLength(2));
    expect(marked()).toBe('detail');
    free();
    await vi.waitFor(() => expect(marked()).toBe('fast'));
  });

  it('marks nothing while it waits for the batch lock', async () => {
    const { mark, marked } = crashMark();
    let grant = () => {};
    const batchLock = {
      acquire: () => new Promise<void>((resolve) => (grant = resolve)),
      release: () => {},
    };
    const ctx = setup(undefined, undefined, { crashMark: mark, batchLock });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.batch.items).toHaveLength(1));
    expect(marked()).toBeNull();
    grant();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(marked()).toBe('normal');
  });

  it('marks the next photo once the one in progress is removed', async () => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png'), file('b.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.batch.remove(ctx.idOf('a.png'));
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    expect(marked()).toBe('normal');
  });

  it('redo marks the new quality', async () => {
    const { mark, marked } = crashMark();
    const ctx = setup(undefined, undefined, { crashMark: mark });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    ctx.batch.redo(ctx.idOf('a.png'), 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(marked()).toBe('fast');
  });
});

describe('createBatch: diagnosis details', () => {
  // a.png se lee como un bitmap de 61 × 40 y su archivo pesa 4 bytes.
  it('keeps the size of each photo, without the error yet', () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))).toEqual({
      width: null,
      height: null,
      bytes: 4,
      cause: null,
    });
  });

  it('keeps what readPhoto threw', async () => {
    const error = new Error('lectura');
    const ctx = setup(undefined, undefined, {
      readPhoto: () => Promise.reject(error),
    });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))).toEqual({
      width: null,
      height: null,
      bytes: 4,
      cause: error,
    });
  });

  it('keeps what segment threw, with the decoded size', async () => {
    const error = new Error('segment');
    const segment = controlledSegmenter();
    segment.segmenter.segment = () => Promise.reject(error);
    const ctx = setup(undefined, segment);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))).toEqual({
      width: 61,
      height: 40,
      bytes: 4,
      cause: error,
    });
  });

  it('keeps the message of an unexpected engine error', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({
      ok: false,
      error: { kind: 'unexpected', message: 'ort: bad input' },
    });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))?.cause).toBe(
      'ort: bad input',
    );
  });

  it('keeps the error that stopped the engine from loading', async () => {
    const error = new Error('import');
    const ctx = setup(undefined, undefined, {
      loadSegmenter: () => Promise.reject(error),
      online: () => true,
    });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))?.cause).toBe(error);
  });

  // El worker de composición no informa la excepción: la causa dice al
  // menos en qué etapa falló (revisión final).
  it('names the stage when composing fails', async () => {
    const ctx = setup(() => ({
      compose: () =>
        Promise.resolve({ ok: false, error: { kind: 'unexpected' } }),
      dispose: () => {},
    }));
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))?.cause).toBe(
      'compose failed',
    );
  });

  it('has no cause for an expected error', async () => {
    const ctx = setup();
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish({ ok: false, error: { kind: 'no-subject' } });
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    expect(ctx.batch.detailsOf(ctx.idOf('a.png'))?.cause).toBeNull();
  });

  it('forgets the cause on retry and everything on remove', async () => {
    const segment = controlledSegmenter();
    segment.segmenter.segment = () => Promise.reject(new Error('segment'));
    const ctx = setup(undefined, segment);
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('failed'));
    const id = ctx.idOf('a.png');
    ctx.batch.retry(id);
    expect(ctx.batch.detailsOf(id)?.cause).toBeNull();
    ctx.batch.remove(id);
    expect(ctx.batch.detailsOf(id)).toBeNull();
  });

  it('knows nothing about a photo that is not there', () => {
    expect(setup().batch.detailsOf(99)).toBeNull();
  });

  it('reports the engine threads and quality state once loaded', async () => {
    const plain = setup();
    expect(plain.batch.engineThreads).toBeNull();
    expect(plain.batch.qualityState('normal')).toBeNull();
    plain.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(plain.status('a.png')).toBe('processing'));
    // El doble no dice cuántos hilos usa.
    expect(plain.batch.engineThreads).toBeNull();
    expect(plain.batch.qualityState('normal')).toBe('ready');

    const segment = controlledSegmenter();
    const ctx = setup(undefined, segment, {
      loadSegmenter: () =>
        Promise.resolve(Object.assign(segment.segmenter, { threads: 4 })),
    });
    ctx.batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    expect(ctx.batch.engineThreads).toBe(4);
  });
});

// El tamaño de la vista previa se conoce apenas se valida la cabecera, antes
// de decodificar: la vista reserva el marco con él (auditoría visual, V1).
describe('createBatch: reserved size', () => {
  it('fills size from the header before the preview exists', async () => {
    const segment = controlledSegmenter();
    let decode: (() => void) | undefined;
    const batch = createBatch({
      readPhoto: (_f, onSize) => {
        onSize?.({ width: 3000, height: 2000 });
        return new Promise((resolve) => {
          decode = () => {
            const photo = bitmap();
            resolve({
              ok: true,
              value: { bitmap: photo, width: 60, height: 40, name: 'a.png' },
            });
          };
        });
      },
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() =>
      expect(batch.items[0]?.size).toEqual({ width: 1024, height: 683 }),
    );
    expect(batch.items[0]?.preview).toBeNull();
    decode?.();
    await vi.waitFor(() => expect(batch.items[0]?.preview).not.toBeNull());
  });

  it('keeps a small photo at its own size', () => {
    expect(previewSize(600, 400)).toEqual({ width: 600, height: 400 });
    expect(previewSize(400, 3000)).toEqual({ width: 137, height: 1024 });
  });

  it('redo drops the old size until the photo opens again', async () => {
    const read = readsByName();
    const ctx = setup(instantComposer, controlledSegmenter(), {
      readPhoto: (f, onSize) => {
        onSize?.({ width: 600, height: 400 });
        return read(f);
      },
    });
    ctx.batch.add([file('a.png'), file('b.png')], 'fast');
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('processing'));
    ctx.segment.finish();
    await vi.waitFor(() => expect(ctx.status('a.png')).toBe('done'));
    expect(ctx.batch.items[0]?.size).toEqual({ width: 600, height: 400 });
    await vi.waitFor(() => expect(ctx.status('b.png')).toBe('processing'));
    ctx.batch.redo(ctx.idOf('a.png'), 'normal');
    expect(ctx.batch.items[1]?.status).toBe('queued');
    expect(ctx.batch.items[1]?.size).toBeNull();
  });

  it('ignores a size that arrives after the photo was removed', async () => {
    const segment = controlledSegmenter();
    let late: ((size: { width: number; height: number }) => void) | undefined;
    const batch = createBatch({
      readPhoto: (_f, onSize) => {
        late = onSize;
        return new Promise(() => {});
      },
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(late).toBeDefined());
    const photo = batch.items[0];
    if (!photo) throw new Error('Sin foto');
    batch.remove(photo.id);
    late?.({ width: 600, height: 400 });
    expect(photo.size).toBeNull();
  });

  it('drops the size when the photo fails', async () => {
    const segment = controlledSegmenter();
    const batch = createBatch({
      readPhoto: (_f, onSize) => {
        onSize?.({ width: 10, height: 10 });
        return Promise.resolve({ ok: false, error: { kind: 'decode-failed' } });
      },
      loadSegmenter: () => Promise.resolve(segment.segmenter),
      createComposer: instantComposer,
    });
    batch.add([file('a.png')], 'normal');
    await vi.waitFor(() => expect(batch.items[0]?.status).toBe('failed'));
    expect(batch.items[0]?.size).toBeNull();
  });
});
