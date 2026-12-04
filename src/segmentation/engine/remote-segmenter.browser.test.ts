import { describe, expect, it } from 'vitest';
import type { EngineRequest } from './protocol';
import { createRemoteSegmenter } from './remote-segmenter';

// El Segmenter remoto contra un worker falso que habla el protocolo sin ORT
// (test-engine.worker.ts).

function fakeWorkers(config: object = {}, url = './test-engine.worker.ts') {
  const sent: EngineRequest[] = [];
  let created = 0;
  const make = () => {
    created++;
    const worker = new Worker(new URL(url, import.meta.url), {
      type: 'module',
      name: JSON.stringify(config),
    });
    const post = worker.postMessage.bind(worker) as (
      message: unknown,
      transfer?: Transferable[],
    ) => void;
    // Anota cada pedido antes de mandarlo.
    (
      worker as unknown as {
        postMessage: (
          message: EngineRequest,
          transfer?: Transferable[],
        ) => void;
      }
    ).postMessage = (message, transfer) => {
      sent.push(message);
      post(message, transfer ?? []);
    };
    return worker;
  };
  return { make, sent, created: () => created };
}

async function bitmap(width: number, height: number) {
  return createImageBitmap(new ImageData(width, height));
}

const signal = () => new AbortController().signal;

describe('remote segmenter', () => {
  it('calls onStorageFull when the worker reports it', async () => {
    const workers = fakeWorkers({ storageFull: true });
    let reported = 0;
    const segmenter = await createRemoteSegmenter({
      keep: true,
      makeWorker: workers.make,
      onStorageFull: () => reported++,
    });
    expect((await segmenter.prepare('fast', () => {}, signal())).ok).toBe(true);
    expect(reported).toBe(1);
  });

  it('waits for hello and mirrors stored states', async () => {
    const workers = fakeWorkers({ stored: ['fast'] });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    expect(segmenter.status('fast')).toBe('stored');
    expect(segmenter.status('normal')).toBe('absent');
    const progress: unknown[] = [];
    const prepared = await segmenter.prepare(
      'fast',
      (p) => progress.push(p),
      signal(),
    );
    expect(prepared).toEqual({ ok: true, value: undefined });
    expect(segmenter.status('fast')).toBe('ready');
    expect(progress).toEqual([{ phase: 'download', loaded: 1, total: 2 }]);
  });

  it('reuses an in-flight prepare for the same quality', async () => {
    const workers = fakeWorkers({ prepareMs: 100 });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    const [a, b] = await Promise.all([
      segmenter.prepare('fast', () => {}, signal()),
      segmenter.prepare('fast', () => {}, signal()),
    ]);
    expect(a.ok && b.ok).toBe(true);
    expect(workers.sent.filter((m) => m.type === 'prepare')).toHaveLength(1);
  });

  it('abort resolves aborted at once and ignores the late result', async () => {
    const workers = fakeWorkers({ segmentMs: 300 });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    const controller = new AbortController();
    const pending = segmenter.segment(
      await bitmap(64, 64),
      'fast',
      controller.signal,
    );
    await new Promise((done) => setTimeout(done, 50));
    const started = performance.now();
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: { kind: 'aborted' } });
    expect(performance.now() - started).toBeLessThan(100);
    expect(workers.sent.map((m) => m.type)).toContain('abort');
    // El resultado tardío no rompe nada: la siguiente foto funciona.
    await new Promise((done) => setTimeout(done, 300));
    const next = await segmenter.segment(
      await bitmap(64, 64),
      'fast',
      signal(),
    );
    expect(next.ok).toBe(true);
  });

  // ORT no se corta a mitad: idle() espera a que el worker termine también
  // lo abortado (#77, la marca de caída).
  it('idle waits for an aborted segment to finish in the worker', async () => {
    const workers = fakeWorkers({ segmentMs: 300 });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    await segmenter.idle();
    const controller = new AbortController();
    const pending = segmenter.segment(
      await bitmap(64, 64),
      'fast',
      controller.signal,
    );
    await new Promise((done) => setTimeout(done, 50));
    controller.abort();
    await pending;
    let idle = false;
    const waiting = segmenter.idle().then(() => (idle = true));
    await new Promise((done) => setTimeout(done, 50));
    expect(idle).toBe(false);
    await waiting;
    expect(idle).toBe(true);
  });

  it('idle resolves when the worker crashes mid-segment', async () => {
    const workers = fakeWorkers({ crashOnSegment: true });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    await segmenter.segment(await bitmap(64, 64), 'fast', signal());
    await expect(segmenter.idle()).resolves.toBeUndefined();
  });

  it('aborting a prepare stops the download and leaves no downloading state', async () => {
    const workers = fakeWorkers({ prepareMs: 300 });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    const controller = new AbortController();
    const pending = segmenter.prepare('fast', () => {}, controller.signal);
    await new Promise((done) => setTimeout(done, 50));
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: { kind: 'aborted' } });
    expect(workers.sent.map((m) => m.type)).toContain('abort');
  });

  it('a crashed worker fails pending calls and is replaced', async () => {
    const workers = fakeWorkers({ crashOnSegment: true });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    const result = await segmenter.segment(
      await bitmap(64, 64),
      'fast',
      signal(),
    );
    expect(result).toEqual({ ok: false, error: { kind: 'unexpected' } });
    expect(segmenter.status('fast')).toBe('absent');
    const again = await segmenter.prepare('fast', () => {}, signal());
    expect(again.ok).toBe(true);
    expect(workers.created()).toBe(2);
  });

  it('segment sends a bitmap of the MODNet input size', async () => {
    const workers = fakeWorkers();
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    const result = await segmenter.segment(
      await bitmap(2000, 1000),
      'fast',
      signal(),
    );
    expect(result.ok && [result.value.width, result.value.height]).toEqual([
      1024, 512,
    ]);
  });

  // Revisión final: un worker que no carga (chunk que ya no existe tras un
  // deploy) no puede dejar la foto colgada.
  it('fails instead of hanging when the worker does not load', async () => {
    const broken = fakeWorkers({}, './no-existe.worker.ts');
    const pending = createRemoteSegmenter({
      keep: null,
      makeWorker: broken.make,
    }).then((segmenter) => segmenter.prepare('fast', () => {}, signal()));
    const timeout = new Promise((done) =>
      setTimeout(() => done('colgado'), 3000),
    );
    expect(await Promise.race([pending, timeout])).toEqual({
      ok: false,
      error: { kind: 'unexpected' },
    });
  });

  // Si ORT no pudo iniciar, el worker queda inservible: el siguiente intento
  // usa uno nuevo.
  it('replaces the worker after a failed prepare', async () => {
    const workers = fakeWorkers({ prepareError: 'unexpected' });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    const first = await segmenter.prepare('fast', () => {}, signal());
    expect(first).toEqual({ ok: false, error: { kind: 'unexpected' } });
    await segmenter.prepare('fast', () => {}, signal());
    expect(workers.created()).toBe(2);
  });

  // --- #51 ---

  it('sends init with keep before anything else', async () => {
    const workers = fakeWorkers();
    await createRemoteSegmenter({ keep: true, makeWorker: workers.make });
    expect(workers.sent[0]).toEqual({ type: 'init', keep: true });
  });

  it('keepStored sends keep', async () => {
    const workers = fakeWorkers();
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    segmenter.keepStored(true);
    expect(workers.sent.at(-1)).toEqual({ type: 'keep', keep: true });
  });

  it('segment sends a square bitmap for Normal', async () => {
    const workers = fakeWorkers();
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('normal', () => {}, signal());
    const result = await segmenter.segment(
      await bitmap(2000, 1000),
      'normal',
      signal(),
    );
    expect(result.ok && [result.value.width, result.value.height]).toEqual([
      512, 512,
    ]);
  });

  it('passes no-subject through', async () => {
    const workers = fakeWorkers({ noSubject: true });
    const segmenter = await createRemoteSegmenter({
      keep: null,
      makeWorker: workers.make,
    });
    await segmenter.prepare('fast', () => {}, signal());
    expect(
      await segmenter.segment(await bitmap(64, 64), 'fast', signal()),
    ).toEqual({ ok: false, error: { kind: 'no-subject' } });
  });
});
