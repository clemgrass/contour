import { zipBlob, type Background } from '../image';
import type { Batch, BatchPhoto } from './batch.svelte';
import { downloadBlob } from './download';
import { t, type Lang } from './i18n';
import { resultFileName } from './result-name';
import {
  planShare,
  planZip,
  uniqueNames,
  zipName,
  type SaveItem,
  type SaveStep,
} from './save-plan';

// "Guardar todo" (docs/specs/2026-11-30-guardar-todo.md): en el celular,
// el menú de compartir en grupos; en los demás casos, un ZIP. Cada paso
// necesita su propio toque, y share() se llama sin trabajo pesado antes:
// los PNG ya están codificados y el ZIP solo junta Blobs.

export interface SaverDeps {
  canShare: () => boolean;
  share: (files: File[]) => Promise<void>;
  download: (blob: Blob, name: string) => void;
  now: () => Date;
}

// Un PNG mínimo para preguntar si se pueden compartir archivos PNG.
const PNG_SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

export const browserDeps: SaverDeps = {
  canShare: () => {
    const probe = new File([PNG_SIGNATURE], 'contour.png', {
      type: 'image/png',
    });
    return (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [probe] }) &&
      matchMedia('(pointer: coarse)').matches
    );
  },
  share: (files) => navigator.share({ files }),
  download: downloadBlob,
  // eslint-disable-next-line svelte/prefer-svelte-reactivity -- solo la hora del ZIP, no se dibuja
  now: () => new Date(),
};

const keyOf = (background: Background) =>
  background.kind === 'color' ? background.color : 'transparent';

interface Sequence {
  background: string;
  names: Map<number, string>;
  steps: SaveStep[];
  index: number;
}

export function createSaver(
  batch: Batch,
  lang: () => Lang,
  deps: SaverDeps = browserDeps,
) {
  let sequence = $state.raw<Sequence | null>(null);
  let error = $state<'share-failed' | null>(null);
  let busy = false;

  const find = (id: number) => batch.items.find((photo) => photo.id === id);
  const savable = (photo: BatchPhoto | undefined) =>
    photo?.status === 'done' && photo.result !== null && !photo.composing;

  // La secuencia vale mientras el fondo sea el mismo y sus fotos sigan
  // listas. Si no, el próximo toque arma otra.
  const current = $derived.by(() => {
    if (!sequence) return null;
    if (sequence.background !== keyOf(batch.background)) return null;
    for (const id of sequence.names.keys()) {
      if (!savable(find(id))) return null;
    }
    return sequence;
  });

  function begin(): Sequence | null {
    const ready = batch.items.filter(savable);
    if (ready.length === 0) return null;
    const names = uniqueNames(
      ready.map((photo) => resultFileName(photo.name, lang())),
    );
    const items: SaveItem[] = ready.map((photo, index) => ({
      id: photo.id,
      name: names[index] ?? '',
      size: photo.result?.png.size ?? 0,
    }));
    return {
      background: keyOf(batch.background),
      // La secuencia se reemplaza entera ($state.raw), nunca se modifica.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      names: new Map(items.map((item) => [item.id, item.name])),
      steps: deps.canShare() ? planShare(items) : planZip(items),
      index: 0,
    };
  }

  function advance(from: Sequence) {
    const index = from.index + 1;
    sequence = index < from.steps.length ? { ...from, index } : null;
  }

  function pngOf(id: number): Blob | null {
    return find(id)?.result?.png ?? null;
  }

  function saveZip(from: Sequence, ids: number[]) {
    const entries = ids.flatMap((id) => {
      const result = find(id)?.result;
      const name = from.names.get(id);
      return result && name
        ? [{ name, data: result.png, crc: result.crc }]
        : [];
    });
    const now = deps.now();
    const base = zipName(now);
    const part = from.steps.filter((step) => step.kind === 'zip').length > 1;
    const name = part ? base.replace('.zip', ` (${from.index + 1}).zip`) : base;
    deps.download(zipBlob(entries, now), name);
    for (const id of ids) batch.markDownloaded(id);
  }

  async function run(from: Sequence) {
    const step = from.steps[from.index];
    if (!step) return;
    if (step.kind === 'zip') {
      saveZip(from, step.ids);
    } else if (step.kind === 'download') {
      const png = pngOf(step.id);
      const name = from.names.get(step.id);
      if (png && name) deps.download(png, name);
      batch.markDownloaded(step.id);
    } else {
      const files = step.ids.flatMap((id) => {
        const png = pngOf(id);
        const name = from.names.get(id);
        return png && name
          ? [new File([png], name, { type: 'image/png' })]
          : [];
      });
      try {
        await deps.share(files);
      } catch (cause) {
        // La persona cerró el menú: el paso queda pendiente.
        if (cause instanceof DOMException && cause.name === 'AbortError') {
          return;
        }
        error = 'share-failed';
        return;
      }
      for (const id of step.ids) batch.markDownloaded(id);
    }
    advance(from);
  }

  return {
    get label() {
      const messages = t(lang());
      if (!current || current.steps.length === 1) return messages.saveAll;
      return messages.saveStep
        .replace('{n}', String(current.index + 1))
        .replace('{total}', String(current.steps.length));
    },
    get enabled() {
      if (current) return true;
      return batch.items.some(savable);
    },
    get error() {
      return error;
    },
    async save() {
      if (busy) return;
      busy = true;
      try {
        error = null;
        const from = current ?? begin();
        sequence = from;
        if (from) await run(from);
      } finally {
        busy = false;
      }
    },
    // Si compartir falló: todas las fotos de la secuencia en ZIP.
    downloadZip() {
      const from = current;
      error = null;
      if (!from) return;
      const items: SaveItem[] = [...from.names].flatMap(([id, name]) => {
        const png = pngOf(id);
        return png ? [{ id, name, size: png.size }] : [];
      });
      const zip: Sequence = { ...from, steps: planZip(items), index: 0 };
      sequence = zip;
      void run(zip);
    },
  };
}

export type Saver = ReturnType<typeof createSaver>;
