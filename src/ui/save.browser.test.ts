import { describe, expect, it, vi } from 'vitest';
import type { Composer, InputError, Photo } from '../image';
import type { Mask, Result, Segmenter } from '../segmentation';
import { readZip } from '../../test/zip-reader';
import { createBatch } from './batch.svelte';
import { createSaver, type SaverDeps } from './save.svelte';

// La secuencia de "Guardar todo" en Chromium, con un lote real y dobles
// propios (docs/specs/2026-11-30-guardar-todo.md).

const MASK: Mask = { width: 1, height: 1, alpha: new Uint8ClampedArray(1) };
const WHITE = { kind: 'color', color: '#ffffff' } as const;

function bitmap(): ImageBitmap {
  const canvas = new OffscreenCanvas(6, 4);
  canvas.getContext('2d')?.fillRect(0, 0, 6, 4);
  return canvas.transferToImageBitmap();
}

const readPhoto = (f: File): Promise<Result<Photo, InputError>> =>
  Promise.resolve({
    ok: true,
    value: { bitmap: bitmap(), width: 6, height: 4, name: f.name },
  });

const segmenter: Segmenter = {
  prepare: () => Promise.resolve({ ok: true, value: undefined }),
  segment: () => Promise.resolve({ ok: true, value: MASK }),
  status: () => 'ready',
  release: () => {},
  clearStored: () => Promise.resolve(),
  keepStored: () => {},
  idle: () => Promise.resolve(),
};

// Cada PNG lleva el nombre de la foto, para reconocerlo en el ZIP.
const composer = (): Composer => ({
  compose: (file) =>
    Promise.resolve({
      ok: true,
      value: {
        png: new Blob([file.name], { type: 'image/png' }),
        preview: bitmap(),
        width: 6,
        height: 4,
        crc: 0,
      },
    }),
  dispose: () => {},
});

async function readyBatch(names: string[]) {
  const batch = createBatch({
    readPhoto,
    loadSegmenter: () => Promise.resolve(segmenter),
    createComposer: composer,
  });
  batch.add(
    names.map((name) => new File([new Uint8Array(4)], name)),
    'normal',
  );
  await vi.waitFor(() =>
    expect(batch.items.every((photo) => photo.status === 'done')).toBe(true),
  );
  return batch;
}

function fakeDeps(shareable: boolean) {
  const shared: File[][] = [];
  const downloads: { blob: Blob; name: string }[] = [];
  let next: (() => Promise<void>) | null = null;
  const deps: SaverDeps = {
    canShare: () => shareable,
    share: (files) => {
      shared.push(files);
      const run = next;
      next = null;
      return run ? run() : Promise.resolve();
    },
    download: (blob, name) => downloads.push({ blob, name }),
    now: () => new Date(2026, 10, 30, 12, 0),
  };
  return {
    deps,
    shared,
    downloads,
    failNext: (name: string) => {
      next = () => Promise.reject(new DOMException('no', name));
    },
  };
}

const names = (count: number) =>
  Array.from({ length: count }, (_, i) => `foto${i + 1}.jpg`);

describe('createSaver', () => {
  it('shares in groups with one tap per step', async () => {
    const batch = await readyBatch(names(12));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    expect(saver.label).toBe('Guardar 10 fotos · 1 de 2');
    await saver.save();
    expect(fake.shared[0]?.map((file) => file.name)).toEqual(
      names(10).map((name) => name.replace('.jpg', '-sin-fondo.png')),
    );
    expect(fake.shared[0]?.[0]?.type).toBe('image/png');
    expect(saver.label).toBe('Guardar 2 fotos · 2 de 2');
    await saver.save();
    expect(fake.shared[1]).toHaveLength(2);
    expect(saver.label).toBe('Todo guardado');
    expect(saver.enabled).toBe(false);
  });

  it('closing the share menu keeps the same step', async () => {
    const batch = await readyBatch(names(12));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    fake.failNext('AbortError');
    await saver.save();
    expect(saver.label).toBe('Guardar 10 fotos · 1 de 2');
    expect(saver.error).toBeNull();
    expect(batch.hasUnsaved).toBe(true);
    await saver.save();
    expect(fake.shared[1]).toEqual(fake.shared[0]);
    expect(saver.label).toBe('Guardar 2 fotos · 2 de 2');
  });

  it('a share error offers the ZIP', async () => {
    const batch = await readyBatch(names(3));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    fake.failNext('NotAllowedError');
    await saver.save();
    expect(saver.error).toBe('share-failed');
    saver.downloadZip();
    expect(saver.error).toBeNull();
    expect(fake.downloads.map((d) => d.name)).toEqual([
      'contour-2026-11-30.zip',
    ]);
    expect(batch.hasUnsaved).toBe(false);
  });

  it('a new background restarts the sequence', async () => {
    const batch = await readyBatch(names(12));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    await saver.save();
    batch.setBackground(WHITE);
    await vi.waitFor(() =>
      expect(batch.items.some((photo) => photo.composing)).toBe(false),
    );
    // Otro fondo es otro PNG: las 12 vuelven a faltar.
    expect(saver.label).toBe('Guardar 10 fotos · 1 de 2');
    await saver.save();
    expect(fake.shared[1]).toHaveLength(10);
  });

  it('a removed photo restarts the sequence', async () => {
    const batch = await readyBatch(names(12));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    await saver.save();
    const last = batch.items.at(-1);
    if (!last) throw new Error('Sin foto');
    batch.remove(last.id);
    // Solo falta guardar la otra del segundo grupo.
    expect(saver.label).toBe('Guardar 1 foto');
    await saver.save();
    expect(fake.shared[1]).toHaveLength(1);
  });

  it('downloads one ZIP when sharing is not available', async () => {
    const batch = await readyBatch(['a.jpg', 'b.jpg', 'a.png']);
    const fake = fakeDeps(false);
    const saver = createSaver(batch, () => 'es', fake.deps);
    expect(saver.label).toBe('Guardar 3 fotos');
    await saver.save();
    expect(fake.shared).toEqual([]);
    expect(fake.downloads).toHaveLength(1);
    const [zip] = fake.downloads;
    expect(zip?.name).toBe('contour-2026-11-30.zip');
    const entries = readZip(new Uint8Array(await zip!.blob.arrayBuffer()));
    expect(entries.map((entry) => entry.name)).toEqual([
      'a-sin-fondo.png',
      'b-sin-fondo.png',
      'a-sin-fondo (2).png',
    ]);
    expect(new TextDecoder().decode(entries[1]?.data)).toBe('b.jpg');
  });

  it('marks the saved photos as downloaded', async () => {
    const batch = await readyBatch(names(12));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    await saver.save();
    expect(batch.items.filter((photo) => photo.downloaded)).toHaveLength(10);
    expect(batch.hasUnsaved).toBe(true);
    await saver.save();
    expect(batch.hasUnsaved).toBe(false);
  });

  it('saves only the photos not saved yet', async () => {
    const batch = await readyBatch(names(3));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    await saver.save();
    expect(saver.label).toBe('Todo guardado');
    batch.add([new File([new Uint8Array(4)], 'nueva.jpg')], 'normal');
    await vi.waitFor(() => expect(saver.label).toBe('Guardar 1 foto'));
    await saver.save();
    expect(fake.shared[1]?.map((file) => file.name)).toEqual([
      'nueva-sin-fondo.png',
    ]);
  });

  it('shows the photos of the next step before the first tap', async () => {
    const batch = await readyBatch(names(12));
    const saver = createSaver(batch, () => 'es', fakeDeps(true).deps);
    const ids = batch.items.map((photo) => photo.id);
    expect([...saver.nextIds]).toEqual(ids.slice(0, 10));
    await saver.save();
    expect([...saver.nextIds]).toEqual(ids.slice(10));
  });

  it('says it is saving while the share menu is open', async () => {
    const batch = await readyBatch(names(3));
    let finish: () => void = () => {};
    const fake = fakeDeps(true);
    fake.deps.share = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const saver = createSaver(batch, () => 'es', fake.deps);
    const saving = saver.save();
    expect(saver.label).toBe('Guardando 3 fotos…');
    expect(saver.enabled).toBe(false);
    finish();
    await saving;
    expect(saver.label).toBe('Todo guardado');
  });

  it('is disabled without ready photos', () => {
    const batch = createBatch({
      readPhoto,
      loadSegmenter: () => new Promise(() => {}),
      createComposer: composer,
    });
    const saver = createSaver(batch, () => 'es', fakeDeps(true).deps);
    expect(saver.enabled).toBe(false);
  });
});

describe('createSaver: final review', () => {
  // Un composer que responde al instante hasta que se cierra la compuerta;
  // después, cada composición espera a `release`.
  function gatedComposer() {
    let gated = false;
    const waiting: (() => void)[] = [];
    const make = (): Composer => ({
      compose: (file) => {
        const value = {
          png: new Blob([file.name], { type: 'image/png' }),
          preview: bitmap(),
          width: 6,
          height: 4,
          crc: 0,
        };
        if (!gated) return Promise.resolve({ ok: true, value });
        return new Promise((resolve) =>
          waiting.push(() => resolve({ ok: true, value })),
        );
      },
      dispose: () => {},
    });
    return {
      make,
      gate: () => (gated = true),
      // Las recomposiciones van de a una: espera a que haya una pedida.
      release: async () => {
        await vi.waitFor(() => expect(waiting.length).toBeGreaterThan(0));
        waiting.shift()?.();
      },
    };
  }

  async function batchWith(make: () => Composer, count: number) {
    const batch = createBatch({
      readPhoto,
      loadSegmenter: () => Promise.resolve(segmenter),
      createComposer: make,
    });
    batch.add(
      names(count).map((name) => new File([new Uint8Array(4)], name)),
      'normal',
    );
    await vi.waitFor(() =>
      expect(batch.items.every((photo) => photo.status === 'done')).toBe(true),
    );
    return batch;
  }

  it('waits for every recomposition before saving', async () => {
    const composer = gatedComposer();
    const batch = await batchWith(composer.make, 3);
    const saver = createSaver(batch, () => 'es', fakeDeps(false).deps);
    composer.gate();
    batch.setBackground(WHITE);
    await composer.release();
    await vi.waitFor(() =>
      expect(batch.items.filter((photo) => !photo.composing)).toHaveLength(1),
    );
    // Dos siguen recomponiéndose: guardar ahora dejaría fuera esas dos.
    expect(saver.enabled).toBe(false);
    await composer.release();
    await composer.release();
    await vi.waitFor(() => expect(saver.enabled).toBe(true));
  });

  it('the ZIP fallback still works after the sequence changed', async () => {
    const batch = await readyBatch(names(3));
    const fake = fakeDeps(true);
    const saver = createSaver(batch, () => 'es', fake.deps);
    fake.failNext('NotAllowedError');
    await saver.save();
    expect(saver.error).toBe('share-failed');
    const last = batch.items.at(-1);
    if (!last) throw new Error('Sin foto');
    batch.remove(last.id);
    saver.downloadZip();
    expect(fake.downloads).toHaveLength(1);
    const entries = readZip(
      new Uint8Array(await fake.downloads[0]!.blob.arrayBuffer()),
    );
    expect(entries).toHaveLength(2);
  });

  it('does not mark a photo saved if its PNG changed while sharing', async () => {
    const batch = await readyBatch(names(2));
    let finish: () => void = () => {};
    const fake = fakeDeps(true);
    fake.deps.share = () =>
      new Promise((resolve) => {
        finish = resolve;
      });
    const saver = createSaver(batch, () => 'es', fake.deps);
    const saving = saver.save();
    batch.setBackground(WHITE);
    await vi.waitFor(() =>
      expect(batch.items.some((photo) => photo.composing)).toBe(false),
    );
    finish();
    await saving;
    expect(batch.items.some((photo) => photo.downloaded)).toBe(false);
    expect(batch.hasUnsaved).toBe(true);
  });

  it('catches an unexpected error at the edge', async () => {
    const batch = await readyBatch(names(2));
    const fake = fakeDeps(true);
    fake.deps.canShare = () => {
      throw new TypeError('sin soporte');
    };
    const saver = createSaver(batch, () => 'es', fake.deps);
    await expect(saver.save()).resolves.toBeUndefined();
    expect(saver.error).toBe('unexpected');
  });
});
