import { describe, expect, it } from 'vitest';
import {
  CRASH_KEY,
  crashAdvice,
  createCrashMark,
  lighterQuality,
  readCrash,
} from './crash-mark';

// La marca de caída (#77, docs/specs/2026-12-04-aviso-caida.md).

// Un Storage mínimo y propio (ADR 0009: fakes de tipos propios).
function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => void data.delete(key),
    setItem: (key, value) => void data.set(key, value),
  };
}

// Como el sessionStorage de una ventana con el almacenamiento bloqueado.
function blockedStorage(): Storage {
  const fail = () => {
    throw new DOMException('blocked', 'SecurityError');
  };
  return {
    ...memoryStorage(),
    getItem: fail,
    setItem: fail,
    removeItem: fail,
  };
}

function setup() {
  const storage = memoryStorage();
  const events = new EventTarget();
  const mark = createCrashMark({ storage, events });
  const stored = () => {
    const raw = storage.getItem(CRASH_KEY);
    return raw === null ? null : (JSON.parse(raw) as Record<string, unknown>);
  };
  const pageshow = (persisted: boolean) =>
    events.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  return { storage, events, mark, stored, pageshow };
}

describe('createCrashMark', () => {
  it('writes the quality and the start time, and stop deletes it', () => {
    const { mark, stored } = setup();
    const stop = mark.start('detail');
    expect(Object.keys(stored() ?? {})).toEqual(['quality', 'startedAt']);
    expect(stored()?.quality).toBe('detail');
    expect(typeof stored()?.startedAt).toBe('number');
    stop();
    expect(stored()).toBeNull();
  });

  // Una inferencia abortada sigue en el worker (ORT no se corta): mientras
  // dura, la marca dice la calidad más pesada en curso (revisión del #77).
  it('keeps the heaviest quality still in progress', () => {
    const { mark, stored } = setup();
    const detail = mark.start('detail');
    const fast = mark.start('fast');
    expect(stored()).toMatchObject({ quality: 'detail' });
    detail();
    expect(stored()).toMatchObject({ quality: 'fast' });
    fast();
    expect(stored()).toBeNull();
  });

  it('stopping twice changes nothing', () => {
    const { mark, stored } = setup();
    const first = mark.start('normal');
    mark.start('normal');
    first();
    first();
    expect(stored()).toMatchObject({ quality: 'normal' });
  });

  it('pagehide deletes it, and pageshow from the bfcache writes it back', () => {
    const { events, mark, stored, pageshow } = setup();
    mark.start('normal');
    events.dispatchEvent(new Event('pagehide'));
    expect(stored()).toBeNull();
    pageshow(false);
    expect(stored()).toBeNull();
    pageshow(true);
    expect(stored()).toMatchObject({ quality: 'normal' });
  });

  it('pageshow writes nothing once the photo is done', () => {
    const { events, mark, stored, pageshow } = setup();
    const stop = mark.start('fast');
    events.dispatchEvent(new Event('pagehide'));
    stop();
    pageshow(true);
    expect(stored()).toBeNull();
  });

  it.each([
    ['blocked', blockedStorage()],
    ['missing', null],
  ])('does not throw with %s storage', (_, storage) => {
    const mark = createCrashMark({ storage, events: null });
    expect(() => mark.start('detail')()).not.toThrow();
  });
});

describe('readCrash', () => {
  it('gives the quality and deletes the mark', () => {
    const storage = memoryStorage();
    storage.setItem(
      CRASH_KEY,
      JSON.stringify({ quality: 'detail', startedAt: 1 }),
    );
    expect(readCrash(storage)).toBe('detail');
    expect(storage.getItem(CRASH_KEY)).toBeNull();
  });

  it.each(['{', '{"quality":"x"}', '"detail"', 'null'])(
    'ignores and deletes %s',
    (raw) => {
      const storage = memoryStorage();
      storage.setItem(CRASH_KEY, raw);
      expect(readCrash(storage)).toBeNull();
      expect(storage.getItem(CRASH_KEY)).toBeNull();
    },
  );

  it('is null without a mark or without storage', () => {
    expect(readCrash(memoryStorage())).toBeNull();
    expect(readCrash(blockedStorage())).toBeNull();
    expect(readCrash(null)).toBeNull();
  });
});

describe('advice and lighter quality', () => {
  it.each([
    ['detail', 'crashAdviceDetail', 'normal'],
    ['normal', 'crashAdviceNormal', 'fast'],
    ['fast', 'crashAdviceFast', 'fast'],
  ] as const)('%s → %s, then %s', (quality, advice, lighter) => {
    expect(crashAdvice(quality)).toBe(advice);
    expect(lighterQuality(quality)).toBe(lighter);
  });
});
