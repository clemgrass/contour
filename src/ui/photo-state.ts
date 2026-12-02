import type { ModelState } from '../segmentation';

// Estado de cada foto y pasos de la pantalla de procesando (spec de la app,
// "Estado de cada foto" y "Pasos que se muestran al procesar").

export type PhotoStatus =
  'queued' | 'opening' | 'waiting-model' | 'processing' | 'done' | 'failed';

export type PhotoEvent =
  | 'open'
  | 'model-needed'
  | 'start'
  | 'finish'
  | 'fail'
  | 'retry'
  | 'redo'
  | 'requeue';

// `requeue`: cambió la calidad global y la foto en curso vuelve a empezar.
// `redo` desde `failed`: una foto sin sujeto se rehace con otra calidad
// (docs/specs/2026-12-02-cambiar-calidad.md).
// `open`: le toca su turno; mientras se decodifica y se carga el motor está
// en `opening` (#52, docs/specs/2026-12-02-progreso-motor.md).
const TRANSITIONS: Partial<
  Record<PhotoStatus, Partial<Record<PhotoEvent, PhotoStatus>>>
> = {
  queued: { open: 'opening' },
  opening: {
    'model-needed': 'waiting-model',
    start: 'processing',
    requeue: 'queued',
  },
  'waiting-model': { start: 'processing', requeue: 'queued' },
  processing: { finish: 'done', requeue: 'queued' },
  failed: { retry: 'queued', redo: 'queued' },
  done: { redo: 'queued' },
};

// Cualquier estado puede fallar. Una transición que la tabla no tiene es un
// error de programación: lanza, con el estado y el evento.
export function nextStatus(
  status: PhotoStatus,
  event: PhotoEvent,
): PhotoStatus {
  if (event === 'fail' && status !== 'failed') return 'failed';
  const next = TRANSITIONS[status]?.[event];
  if (next === undefined) {
    throw new Error(`Transición inválida: ${status} con ${event}`);
  }
  return next;
}

export type Step = 'download' | 'prepare' | 'segment' | 'ready';

// La descarga solo si la calidad no está en el navegador; "Preparando" solo
// si no está lista.
export function stepsFor(model: ModelState): Step[] {
  switch (model) {
    case 'absent':
    case 'downloading':
    case 'failed':
      return ['download', 'prepare', 'segment', 'ready'];
    case 'stored':
    case 'assembling':
      return ['prepare', 'segment', 'ready'];
    case 'ready':
      return ['segment', 'ready'];
  }
}

// Peso de cada paso según su duración esperada: la descarga domina la
// primera vez. *Decisión de Claude* (la spec lo deja a quien construya).
const WEIGHTS: Record<Step, number> = {
  download: 70,
  prepare: 10,
  segment: 20,
  ready: 0,
};

// De 0 a 1. Nunca llega a 1 antes de que la foto esté lista.
export function overallProgress(
  steps: Step[],
  current: { step: Step; fraction: number },
): number {
  if (current.step === 'ready') return 1;
  const total = steps.reduce((sum, step) => sum + WEIGHTS[step], 0);
  // Sin pasos todavía (la foto se está abriendo): 0, nunca NaN.
  if (total === 0) return 0;
  let done = 0;
  for (const step of steps) {
    if (step === current.step) break;
    done += WEIGHTS[step];
  }
  const fraction = Math.min(1, Math.max(0, current.fraction));
  const value = (done + WEIGHTS[current.step] * fraction) / total;
  return Math.min(0.99, value);
}
