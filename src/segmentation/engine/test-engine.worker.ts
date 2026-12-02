import type { EngineRequest, EngineResponse } from './protocol';

// Worker falso para remote-segmenter.browser.test.ts: habla el protocolo
// sin ORT. Su comportamiento llega en `self.name`, como JSON.

interface FakeConfig {
  stored?: ('fast' | 'normal' | 'detail')[];
  prepareMs?: number;
  segmentMs?: number;
  crashOnSegment?: boolean;
  // `prepare` responde con este error (por ejemplo, ORT no pudo iniciar).
  prepareError?: 'unexpected' | 'out-of-memory';
  // `segment` responde que la máscara salió vacía (ADR 0024).
  noSubject?: boolean;
  // `prepare` avisa que no hubo espacio para guardar (#52).
  storageFull?: boolean;
}

const config = JSON.parse(self.name || '{}') as FakeConfig;
const post = (message: EngineResponse) => self.postMessage(message);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

post({
  type: 'hello',
  stored: config.stored ?? [],
  threads: 1,
  isolated: false,
});

self.onmessage = async ({ data }: MessageEvent<EngineRequest>) => {
  if (data.type === 'prepare') {
    post({ type: 'state', quality: data.quality, state: 'downloading' });
    post({
      type: 'progress',
      id: data.id,
      progress: { phase: 'download', loaded: 1, total: 2 },
    });
    await wait(config.prepareMs ?? 20);
    if (config.storageFull) post({ type: 'storage-full' });
    if (config.prepareError) {
      post({ type: 'state', quality: data.quality, state: 'failed' });
      post({
        type: 'done',
        id: data.id,
        result: { ok: false, error: { kind: config.prepareError } },
      });
      return;
    }
    post({ type: 'state', quality: data.quality, state: 'ready' });
    post({ type: 'done', id: data.id, result: { ok: true, value: null } });
  } else if (data.type === 'segment') {
    if (config.crashOnSegment) {
      setTimeout(() => {
        throw new Error('El worker falso se cae a propósito.');
      });
      return;
    }
    const { width, height } = data.image;
    data.image.close();
    await wait(config.segmentMs ?? 20);
    if (config.noSubject) {
      post({
        type: 'done',
        id: data.id,
        result: { ok: false, error: { kind: 'no-subject' } },
      });
      return;
    }
    post({
      type: 'done',
      id: data.id,
      result: {
        ok: true,
        value: { width, height, alpha: new Uint8ClampedArray(width * height) },
      },
    });
  } else if (data.type === 'clear') {
    post({ type: 'done', id: data.id, result: { ok: true, value: null } });
  }
};
