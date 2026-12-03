import type { PhotoStatus } from './photo-state';

// Funciones puras del lote (docs/specs/2026-11-30-lote.md). El estado con
// runas vive en batch.svelte.ts.

export interface QueueItem {
  id: number;
  status: PhotoStatus;
}

const busy = (status: PhotoStatus) =>
  status === 'opening' || status === 'processing' || status === 'waiting-model';

// Una foto a la vez (ADR 0005): la siguiente solo si ninguna está en curso.
export function nextQueued(items: readonly QueueItem[]): number | null {
  if (items.some((item) => busy(item.status))) return null;
  return items.find((item) => item.status === 'queued')?.id ?? null;
}

// Posición 1, 2, 3… entre las fotos en cola.
export function queuePosition(
  items: readonly QueueItem[],
  id: number,
): number | null {
  const queued = items.filter((item) => item.status === 'queued');
  const index = queued.findIndex((item) => item.id === id);
  return index === -1 ? null : index + 1;
}

export function summary(items: readonly QueueItem[]): {
  done: number;
  total: number;
} {
  return {
    done: items.filter((item) => item.status === 'done').length,
    total: items.length,
  };
}

// Las fotos listas que no tienen el fondo `target`: primero la abierta y
// después el resto en el orden de la lista. `background` va serializado.
export function recomposeOrder(
  items: readonly (QueueItem & { background: string })[],
  target: string,
  openId: number | null,
): number[] {
  const stale = items
    .filter((item) => item.status === 'done' && item.background !== target)
    .map((item) => item.id);
  if (openId === null || !stale.includes(openId)) return stale;
  return [openId, ...stale.filter((id) => id !== openId)];
}
