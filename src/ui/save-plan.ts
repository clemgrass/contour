import { ZIP_MAX_BYTES } from '../image';

// Pasos y nombres de "Guardar todo" (docs/specs/2026-11-30-guardar-todo.md).
// Cada paso necesita su propio toque: share() consume la activación.

export interface SaveItem {
  id: number;
  name: string;
  size: number;
}

export type SaveStep =
  | { kind: 'share'; ids: number[] }
  | { kind: 'download'; id: number }
  | { kind: 'zip'; ids: number[] };

// Límites de Chrome al compartir: 10 archivos y 50 MiB en total
// (docs/investigacion/2026-11-29-compartir-archivos.md).
export const SHARE_LIMITS = { files: 10, bytes: 50 * 2 ** 20 };

export function planShare(
  items: readonly SaveItem[],
  limits = SHARE_LIMITS,
): SaveStep[] {
  const steps: SaveStep[] = [];
  let group: number[] = [];
  let bytes = 0;
  const close = () => {
    if (group.length > 0) steps.push({ kind: 'share', ids: group });
    group = [];
    bytes = 0;
  };
  for (const item of items) {
    // Una foto que sola llega al límite se descarga aparte, en su lugar.
    if (item.size >= limits.bytes) {
      close();
      steps.push({ kind: 'download', id: item.id });
      continue;
    }
    if (group.length === limits.files || bytes + item.size >= limits.bytes) {
      close();
    }
    group.push(item.id);
    bytes += item.size;
  }
  close();
  return steps;
}

// Bytes de las cabeceras de una entrada en src/image/zip.ts: la local
// (30 + nombre) y la del directorio central (46 + nombre).
const encoder = new TextEncoder();
const entryOverhead = (name: string) => 76 + 2 * encoder.encode(name).length;
const END_OF_CENTRAL_DIRECTORY = 22;

// ZIPs de menos de `maxBytes`, en orden. Sin ZIP64: lo que no cabe en uno se
// guarda en el siguiente.
export function planZip(
  items: readonly SaveItem[],
  maxBytes = ZIP_MAX_BYTES,
): SaveStep[] {
  const steps: SaveStep[] = [];
  let group: number[] = [];
  let bytes = END_OF_CENTRAL_DIRECTORY;
  for (const item of items) {
    const cost = item.size + entryOverhead(item.name);
    if (END_OF_CENTRAL_DIRECTORY + cost > maxBytes) {
      throw new Error(`${item.name} no cabe en un ZIP`);
    }
    if (bytes + cost > maxBytes) {
      steps.push({ kind: 'zip', ids: group });
      group = [];
      bytes = END_OF_CENTRAL_DIRECTORY;
    }
    group.push(item.id);
    bytes += cost;
  }
  if (group.length > 0) steps.push({ kind: 'zip', ids: group });
  return steps;
}

// "a.png", "a.png" → "a.png", "a (2).png". Sin distinguir mayúsculas:
// Windows y macOS no las distinguen al extraer.
export function uniqueNames(names: readonly string[]): string[] {
  const taken = new Set(names.map((name) => name.toLowerCase()));
  const used = new Set<string>();
  return names.map((name) => {
    const key = name.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
    const dot = name.toLowerCase().endsWith('.png')
      ? name.length - 4
      : name.length;
    const base = name.slice(0, dot);
    for (let n = 2; ; n++) {
      const candidate = `${base} (${n}).png`;
      const candidateKey = candidate.toLowerCase();
      if (!used.has(candidateKey) && !taken.has(candidateKey)) {
        used.add(candidateKey);
        return candidate;
      }
    }
  });
}

const pad = (value: number) => String(value).padStart(2, '0');

export function zipName(date: Date): string {
  return `contour-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.zip`;
}
