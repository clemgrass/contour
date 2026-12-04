import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrepareProgress, Quality } from '../types';
import {
  createFakeSegmenter,
  FAKE_MARKER,
  readFakeOptions,
} from './fake-segmenter';

// FakeSegmenter (spec de la app, "La interfaz Segmenter"): máscaras
// sintéticas y deterministas, para construir y probar sin el modelo.

const BITMAP = {} as ImageBitmap;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('FakeSegmenter', () => {
  it('carries the marker the production build must not contain', () => {
    expect(createFakeSegmenter({ pace: 'fast' }).name).toBe(FAKE_MARKER);
    expect(FAKE_MARKER).toBe('contour-fake-segmenter');
  });

  it('reports download progress and then assemble', async () => {
    const segmenter = createFakeSegmenter({ pace: 'fast' });
    const events: PrepareProgress[] = [];
    const done = segmenter.prepare(
      'normal',
      (p) => events.push(p),
      new AbortController().signal,
    );
    await vi.runAllTimersAsync();
    expect(await done).toEqual({ ok: true, value: undefined });
    const downloads = events.filter((e) => e.phase === 'download');
    expect(downloads.length).toBeGreaterThan(1);
    expect(downloads.at(-1)).toEqual({
      phase: 'download',
      loaded: 73_000_000,
      total: 73_000_000,
    });
    expect(events.at(-1)).toEqual({ phase: 'assemble' });
  });

  it('is ready after prepare and absent before', async () => {
    const segmenter = createFakeSegmenter({ pace: 'fast' });
    expect(segmenter.status('normal')).toBe('absent');
    const done = segmenter.prepare(
      'normal',
      () => {},
      new AbortController().signal,
    );
    await vi.runAllTimersAsync();
    await done;
    expect(segmenter.status('normal')).toBe('ready');
    segmenter.release('normal');
    expect(segmenter.status('normal')).toBe('stored');
  });

  it('returns a centered ellipse mask, the same every time', async () => {
    const segmenter = createFakeSegmenter({ pace: 'fast' });
    const run = async () => {
      const result = segmenter.segment(
        BITMAP,
        'normal',
        new AbortController().signal,
      );
      await vi.runAllTimersAsync();
      return result;
    };
    const first = await run();
    const second = await run();
    if (!first.ok || !second.ok) throw new Error('El fake falló');
    const { width, height, alpha } = first.value;
    expect([width, height]).toEqual([320, 320]);
    expect(alpha[0]).toBe(0);
    expect(alpha[160 * width + 160]).toBe(255);
    expect(second.value.alpha).toEqual(alpha);
  });

  it('stops when aborted', async () => {
    const segmenter = createFakeSegmenter({ pace: 'slow' });
    const controller = new AbortController();
    const prepared = segmenter.prepare('normal', () => {}, controller.signal);
    const segmented = segmenter.segment(BITMAP, 'normal', controller.signal);
    controller.abort();
    await vi.runAllTimersAsync();
    expect(await prepared).toEqual({ ok: false, error: { kind: 'aborted' } });
    expect(await segmented).toEqual({ ok: false, error: { kind: 'aborted' } });
  });
});

describe('readFakeOptions', () => {
  it('reads the pace from the URL', () => {
    expect(readFakeOptions('?fake=slow')).toEqual({ pace: 'slow' });
    expect(readFakeOptions('')).toEqual({ pace: 'fast' });
    expect(readFakeOptions('?fake=empty')).toEqual({
      pace: 'fast',
      empty: ['fast', 'normal', 'detail'],
    });
    expect(readFakeOptions('?fake=empty-normal')).toEqual({
      pace: 'fast',
      empty: ['normal'],
    });
    expect(readFakeOptions('?fake=otro')).toEqual({ pace: 'fast' });
  });
});

describe('empty masks', () => {
  const image = { width: 10, height: 10 } as ImageBitmap;

  async function segmentWith(search: string, quality: Quality) {
    const segmenter = createFakeSegmenter(readFakeOptions(search));
    const result = segmenter.segment(
      image,
      quality,
      new AbortController().signal,
    );
    await vi.runAllTimersAsync();
    return result;
  }

  it('returns no-subject with ?fake=empty', async () => {
    expect(await segmentWith('?fake=empty', 'fast')).toEqual({
      ok: false,
      error: { kind: 'no-subject' },
    });
  });

  // Para rehacer con otra calidad (#46): solo Normal sale vacía.
  it('returns no-subject only for Normal with ?fake=empty-normal', async () => {
    expect(await segmentWith('?fake=empty-normal', 'normal')).toEqual({
      ok: false,
      error: { kind: 'no-subject' },
    });
    expect((await segmentWith('?fake=empty-normal', 'fast')).ok).toBe(true);
  });
});

// Los errores del motor, para los tests de Playwright (#52).
describe('engine errors', () => {
  const image = { width: 10, height: 10 } as ImageBitmap;
  const never = new AbortController().signal;

  async function prepare(
    segmenter: ReturnType<typeof createFakeSegmenter>,
    quality: Quality = 'normal',
  ) {
    const result = segmenter.prepare(quality, () => {}, never);
    await vi.runAllTimersAsync();
    return result;
  }

  it('reads the error modes from the URL', () => {
    expect(readFakeOptions('?fake=download-failed')).toEqual({
      pace: 'fast',
      fail: 'download-failed',
    });
    expect(readFakeOptions('?fake=integrity-failed')).toEqual({
      pace: 'fast',
      fail: 'integrity-failed',
    });
    expect(readFakeOptions('?fake=oom')).toEqual({ pace: 'fast', oom: true });
    expect(readFakeOptions('?fake=storage-full')).toEqual({
      pace: 'fast',
      storageFull: true,
    });
  });

  it.each(['download-failed', 'integrity-failed'] as const)(
    'fails the first download with %s, then succeeds',
    async (kind) => {
      const segmenter = createFakeSegmenter({ pace: 'fast', fail: kind });
      expect(await prepare(segmenter)).toEqual({
        ok: false,
        error: { kind },
      });
      expect(segmenter.status('normal')).toBe('failed');
      expect(await prepare(segmenter)).toEqual({ ok: true, value: undefined });
    },
  );

  it('is offline when the browser is offline and the quality is absent', async () => {
    let online = true;
    const segmenter = createFakeSegmenter({
      pace: 'fast',
      online: () => online,
    });
    expect((await prepare(segmenter, 'fast')).ok).toBe(true);
    online = false;
    expect(await prepare(segmenter)).toEqual({
      ok: false,
      error: { kind: 'offline' },
    });
    // Rápido ya está lista: no hace falta internet.
    expect((await prepare(segmenter, 'fast')).ok).toBe(true);
  });

  it('oom fails segment except with fast', async () => {
    const segmenter = createFakeSegmenter({ pace: 'fast', oom: true });
    const normal = segmenter.segment(image, 'normal', never);
    const fast = segmenter.segment(image, 'fast', never);
    await vi.runAllTimersAsync();
    expect(await normal).toEqual({
      ok: false,
      error: { kind: 'out-of-memory' },
    });
    expect((await fast).ok).toBe(true);
  });

  it('storage-full calls onStorageFull when keep turns true', () => {
    const onStorageFull = vi.fn();
    const segmenter = createFakeSegmenter({
      pace: 'fast',
      storageFull: true,
      onStorageFull,
    });
    segmenter.keepStored(false);
    expect(onStorageFull).not.toHaveBeenCalled();
    segmenter.keepStored(true);
    expect(onStorageFull).toHaveBeenCalledTimes(1);
  });

  // Como el motor real: con "Guardar" ya respondido en otra visita, avisa al
  // terminar la descarga, una sola vez.
  it('storage-full with keep at load warns once after the download', async () => {
    const onStorageFull = vi.fn();
    const segmenter = createFakeSegmenter({
      pace: 'fast',
      storageFull: true,
      keep: true,
      onStorageFull,
    });
    expect(onStorageFull).not.toHaveBeenCalled();
    expect((await prepare(segmenter)).ok).toBe(true);
    expect(onStorageFull).toHaveBeenCalledTimes(1);
    segmenter.keepStored(true);
    expect(onStorageFull).toHaveBeenCalledTimes(1);
  });

  it('storage-full without keep does not warn after the download', async () => {
    const onStorageFull = vi.fn();
    const segmenter = createFakeSegmenter({
      pace: 'fast',
      storageFull: true,
      keep: false,
      onStorageFull,
    });
    expect((await prepare(segmenter)).ok).toBe(true);
    expect(onStorageFull).not.toHaveBeenCalled();
  });
});

// Una calidad guardada, para probar la preparación anticipada (52b).
describe('stored qualities', () => {
  const never = new AbortController().signal;

  // El motor tarda en cargar solo en este modo: `slow` sigue igual para los
  // tests con el reloj en pausa (revisión final del 52b).
  it('reads the slow-open mode', () => {
    expect(readFakeOptions('?fake=slow-open')).toEqual({
      pace: 'slow',
      slowOpen: true,
    });
    expect(readFakeOptions('?fake=slow')).toEqual({ pace: 'slow' });
  });

  it('reads the stored mode', () => {
    expect(readFakeOptions('?fake=stored')).toEqual({
      pace: 'fast',
      stored: true,
    });
  });

  it('starts stored and prepares without downloading', async () => {
    const segmenter = createFakeSegmenter({ pace: 'fast', stored: true });
    expect(segmenter.status('normal')).toBe('stored');
    const phases: string[] = [];
    const result = segmenter.prepare(
      'normal',
      (progress) => phases.push(progress.phase),
      never,
    );
    await vi.runAllTimersAsync();
    expect(await result).toEqual({ ok: true, value: undefined });
    expect(phases).toEqual(['assemble']);
    expect(segmenter.status('normal')).toBe('ready');
  });
});

// "Copiar diagnóstico" (#78): un error inesperado de verdad, que lanza.
describe('?fake=throw', () => {
  it('reads the option', () => {
    expect(readFakeOptions('?fake=throw')).toEqual({
      pace: 'fast',
      throws: true,
    });
  });

  it('segment rejects with an Error', async () => {
    const segmenter = createFakeSegmenter(readFakeOptions('?fake=throw'));
    const result = segmenter.segment(
      BITMAP,
      'fast',
      new AbortController().signal,
    );
    const settled = expect(result).rejects.toThrow('fake: segment threw');
    await vi.runAllTimersAsync();
    await settled;
  });
});
