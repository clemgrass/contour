import type { Quality } from '../segmentation';

// El texto de "Copiar diagnóstico" (#78, docs/specs/2026-12-04-diagnostico.md).
// Claves fijas en inglés: se lee igual en cualquier idioma. Nunca la foto ni
// su nombre: solo su ancho, su alto y su peso.

declare const __APP_COMMIT__: string;

// El commit de este build, el mismo de version.json (vite.config.ts).
export const APP_COMMIT: string = __APP_COMMIT__;

export interface DiagnosisInput {
  commit: string;
  userAgent: string;
  isolated: boolean;
  // Hilos del motor; null si no se cargó.
  threads: number | null;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
  quality: Quality;
  // El estado de esa calidad en el motor, o "not loaded".
  qualityState: string;
  error: string;
  // La excepción que causó el error, si hubo una.
  cause: unknown;
  photo: { width: number | null; height: number | null; bytes: number };
  // Solo para borrarlo del texto.
  name: string;
}

const known = (value: number | null) => (value === null ? 'unknown' : value);

export function diagnosis(input: DiagnosisInput): string {
  const { cause, photo } = input;
  const lines = [
    `version: ${input.commit}`,
    `browser: ${input.userAgent}`,
    `crossOriginIsolated: ${input.isolated}`,
    `threads: ${input.threads ?? 'not loaded'}`,
    `hardwareConcurrency: ${known(input.hardwareConcurrency)}`,
    `deviceMemory: ${known(input.deviceMemory)}`,
    `quality: ${input.quality} (${input.qualityState})`,
    `error: ${input.error}`,
  ];
  // Solo el mensaje y el stack vienen de afuera y pueden traer el nombre.
  // Las demás líneas las arma la app: ahí un nombre corto como "1.jpg"
  // borraría parte del commit o de los tamaños (revisión final).
  const clean = (text: string) => withoutName(text, input.name);
  if (cause instanceof Error) {
    lines.push(`message: ${clean(cause.message)}`);
    if (cause.stack) lines.push(`stack: ${clean(cause.stack)}`);
  } else if (cause !== null && cause !== undefined) {
    lines.push(`message: ${clean(describe(cause))}`);
  }
  lines.push(
    `photo: ${photo.width ?? '?'}x${photo.height ?? '?'}, ${photo.bytes} bytes`,
  );
  return lines.join('\n');
}

// Lo que se lanzó sin ser un Error: un objeto va como JSON, no como
// "[object Object]".
function describe(cause: unknown): string {
  if (typeof cause === 'string') return cause;
  try {
    return JSON.stringify(cause) ?? Object.prototype.toString.call(cause);
  } catch {
    return Object.prototype.toString.call(cause);
  }
}

// Reemplaza el nombre, con y sin extensión, por [foto]. En una sola pasada:
// así un nombre como "foto.jpg" no vuelve a tocar el [foto] recién puesto.
function withoutName(text: string, name: string): string {
  const stem = name.replace(/\.[^.]*$/, '');
  const names = [name, stem]
    .filter((part) => part !== '')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (names.length === 0) return text;
  return text.replace(new RegExp(names.join('|'), 'g'), '[foto]');
}
