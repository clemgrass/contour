import { describe, expect, it } from 'vitest';
import {
  nextQueued,
  queuePosition,
  recomposeOrder,
  summary,
  type QueueItem,
} from './batch';

// Funciones puras del lote (docs/specs/2026-11-30-lote.md).

const items = (...statuses: QueueItem['status'][]): QueueItem[] =>
  statuses.map((status, index) => ({ id: index + 1, status }));

describe('nextQueued', () => {
  it('takes the first queued photo, skipping done and failed ones', () => {
    expect(nextQueued(items('done', 'failed', 'queued', 'queued'))).toBe(3);
  });

  it('gives null with an empty batch', () => {
    expect(nextQueued([])).toBeNull();
  });

  it('gives null while another photo is processing or waiting', () => {
    expect(nextQueued(items('processing', 'queued'))).toBeNull();
    expect(nextQueued(items('queued', 'waiting-model', 'queued'))).toBeNull();
    expect(nextQueued(items('opening', 'queued'))).toBeNull();
  });
});

describe('queuePosition', () => {
  it('counts 1, 2, 3 among queued photos only', () => {
    const list = items('processing', 'queued', 'done', 'queued', 'queued');
    expect([2, 4, 5].map((id) => queuePosition(list, id))).toEqual([1, 2, 3]);
  });

  it('gives null for a photo that is not queued', () => {
    expect(queuePosition(items('processing', 'queued'), 1)).toBeNull();
  });

  it('gives null for an unknown id', () => {
    expect(queuePosition(items('queued'), 99)).toBeNull();
  });
});

describe('summary', () => {
  it('counts only done photos', () => {
    expect(summary(items('done', 'processing', 'done', 'failed'))).toEqual({
      done: 2,
      total: 4,
    });
  });

  it('gives zero of zero with an empty batch', () => {
    expect(summary([])).toEqual({ done: 0, total: 0 });
  });

  it('does not count failed photos as done', () => {
    expect(summary(items('failed'))).toEqual({ done: 0, total: 1 });
  });
});

describe('recomposeOrder', () => {
  const withBackgrounds = (
    ...entries: [QueueItem['status'], string][]
  ): (QueueItem & { background: string })[] =>
    entries.map(([status, background], index) => ({
      id: index + 1,
      status,
      background,
    }));

  it('puts the open photo first, then the list order', () => {
    const list = withBackgrounds(
      ['done', 'white'],
      ['done', 'white'],
      ['done', 'white'],
    );
    expect(recomposeOrder(list, 'black', 2)).toEqual([2, 1, 3]);
  });

  it('skips photos already composed with the target', () => {
    const list = withBackgrounds(['done', 'black'], ['done', 'white']);
    expect(recomposeOrder(list, 'black', 1)).toEqual([2]);
  });

  it('only takes done photos', () => {
    const list = withBackgrounds(
      ['processing', 'white'],
      ['queued', 'white'],
      ['failed', 'white'],
    );
    expect(recomposeOrder(list, 'black', null)).toEqual([]);
  });
});
