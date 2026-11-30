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
  let error = $state<'share-failed' | 'unexpected' | null>(null);
  // Cuántas fotos se están guardando (menú de compartir abierto), o null.
  let saving = $state<number | null>(null);
  // `canShare` se pregunta una vez: no cambia durante la página.
  let shareable: boolean | undefined;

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

  // Solo las listas que todavía no se guardaron: "Guardar todo" nunca
  // duplica fotos en la galería (decisión del usuario, 2026-11-30).
  function begin(mode: 'auto' | 'zip' = 'auto'): Sequence | null {
    const ready = batch.items.filter(
      (photo) => savable(photo) && !photo.downloaded,
    );
    if (ready.length === 0) return null;
    const names = uniqueNames(
      ready.map((photo) => resultFileName(photo.name, lang())),
    );
    const items: SaveItem[] = ready.map((photo, index) => ({
      id: photo.id,
      name: names[index] ?? '',
      size: photo.result?.png.size ?? 0,
    }));
    const share = mode === 'auto' && (shareable ??= deps.canShare());
    return {
      background: keyOf(batch.background),
      // La secuencia se reemplaza entera ($state.raw), nunca se modifica.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity
      names: new Map(items.map((item) => [item.id, item.name])),
      steps: share ? planShare(items) : planZip(items),
      index: 0,
    };
  }

  // Lo que guardaría el próximo toque: la secuencia en curso o, si no hay,
  // la que se armaría. Así las filas de ese paso se ven antes de tocar.
  const plan = $derived.by(() => {
    if (current) return current;
    try {
      return begin();
    } catch {
      return null;
    }
  });
  const nextIds = $derived.by((): readonly number[] => {
    const step = plan?.steps[plan.index];
    if (!step) return [];
    return step.kind === 'download' ? [step.id] : step.ids;
  });

  // Mientras alguna foto lista se recompone con otro fondo, guardar dejaría
  // fuera esa foto: se espera.
  const recomposing = () =>
    batch.items.some((photo) => photo.status === 'done' && photo.composing);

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
      // Lo que se comparte es este PNG: si el fondo cambia mientras el menú
      // está abierto, la foto nueva no queda como guardada.
      // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, no se dibuja
      const sent = new Map(step.ids.map((id) => [id, find(id)?.result]));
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
      for (const id of step.ids) {
        const result = find(id)?.result;
        if (result && result === sent.get(id)) batch.markDownloaded(id);
      }
    }
    advance(from);
  }

  return {
    get label() {
      const messages = t(lang());
      const count = (n: number, one: string, many: string) =>
        n === 1 ? one : many.replace('{n}', String(n));
      if (saving !== null) {
        return count(saving, messages.savingOne, messages.savingMany);
      }
      if (!plan) {
        const anyReady = batch.items.some(savable);
        return anyReady ? messages.allSaved : messages.saveAll;
      }
      const text = count(nextIds.length, messages.saveOne, messages.saveMany);
      if (plan.steps.length === 1) return text;
      return (
        text +
        messages.saveStepSuffix
          .replace('{i}', String(plan.index + 1))
          .replace('{total}', String(plan.steps.length))
      );
    },
    get enabled() {
      return saving === null && !recomposing() && plan !== null;
    },
    // Las fotos del próximo paso, para marcarlas en la lista.
    get nextIds() {
      return nextIds;
    },
    get error() {
      return error;
    },
    async save() {
      if (saving !== null || recomposing()) return;
      try {
        error = null;
        const from = current ?? begin();
        sequence = from;
        const step = from?.steps[from.index];
        if (!from || !step) return;
        saving = step.kind === 'download' ? 1 : step.ids.length;
        await run(from);
      } catch {
        // Inesperado: se atrapa en el borde y se explica (ADR 0005).
        error = 'unexpected';
      } finally {
        saving = null;
      }
    },
    // Si compartir falló: las fotos de la secuencia en ZIP. Si la secuencia
    // ya no vale (otro fondo, una foto quitada), las listas de ahora.
    downloadZip() {
      error = null;
      try {
        const from = current ?? begin('zip');
        if (!from) return;
        const items: SaveItem[] = [...from.names].flatMap(([id, name]) => {
          const png = pngOf(id);
          return png ? [{ id, name, size: png.size }] : [];
        });
        const zip: Sequence = { ...from, steps: planZip(items), index: 0 };
        sequence = zip;
        void run(zip);
      } catch {
        error = 'unexpected';
      }
    },
  };
}

export type Saver = ReturnType<typeof createSaver>;
