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
