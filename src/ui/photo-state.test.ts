import { describe, expect, it } from 'vitest';
import {
  nextStatus,
  overallProgress,
  stepsFor,
  type PhotoEvent,
  type PhotoStatus,
  type Step,
} from './photo-state';

// Tabla "Estado de cada foto" de la spec de la app.
describe('nextStatus', () => {
  it.each([
    ['waiting-model', 'start', 'processing'],
    ['processing', 'finish', 'done'],
    ['failed', 'retry', 'queued'],
    ['done', 'redo', 'queued'],
    // Cambiar la calidad global reinicia la foto en curso, y una foto sin
    // sujeto se rehace con otra (#46).
    ['waiting-model', 'requeue', 'queued'],
    ['processing', 'requeue', 'queued'],
    ['failed', 'redo', 'queued'],
    // La foto en turno se abre: decodificar y cargar el motor (#52).
    ['queued', 'open', 'opening'],
    ['opening', 'model-needed', 'waiting-model'],
    ['opening', 'start', 'processing'],
    ['opening', 'requeue', 'queued'],
  ] as const)('%s + %s → %s', (status, event, expected) => {
    expect(nextStatus(status, event)).toBe(expected);
  });

  it.each([
    'queued',
    'opening',
    'waiting-model',
    'processing',
    'done',
  ] as const)('fails from %s', (status) => {
    expect(nextStatus(status, 'fail')).toBe('failed');
  });

  it.each([
    ['done', 'start'],
    ['queued', 'finish'],
    ['processing', 'retry'],
    ['failed', 'finish'],
    ['waiting-model', 'redo'],
    ['queued', 'requeue'],
    ['done', 'requeue'],
    ['opening', 'finish'],
    ['opening', 'open'],
    // La foto en turno siempre pasa por `opening` (#52).
    ['queued', 'model-needed'],
    ['queued', 'start'],
  ] as [PhotoStatus, PhotoEvent][])(
    'rejects %s + %s, naming both',
    (status, event) => {
      expect(() => nextStatus(status, event)).toThrow(
        new RegExp(`${status}.*${event}`),
      );
    },
  );
});

describe('stepsFor', () => {
  it('downloads when the quality is not in the browser', () => {
    const all: Step[] = ['download', 'prepare', 'segment', 'ready'];
    expect(stepsFor('absent')).toEqual(all);
    expect(stepsFor('downloading')).toEqual(all);
    expect(stepsFor('failed')).toEqual(all);
  });

  it('only prepares when the quality is stored', () => {
    expect(stepsFor('stored')).toEqual(['prepare', 'segment', 'ready']);
    expect(stepsFor('assembling')).toEqual(['prepare', 'segment', 'ready']);
  });

  it('goes straight to the photo when the quality is ready', () => {
    expect(stepsFor('ready')).toEqual(['segment', 'ready']);
  });
});

describe('overallProgress', () => {
  const steps = stepsFor('absent');

  // Revisión final del 52b: una foto reintentada se abre sin pasos.
  it('is 0 without steps, never NaN', () => {
    expect(overallProgress([], { step: 'segment', fraction: 0 })).toBe(0);
  });

  it('grows with each step and never goes back', () => {
    const points = [
      overallProgress(steps, { step: 'download', fraction: 0 }),
      overallProgress(steps, { step: 'download', fraction: 0.5 }),
      overallProgress(steps, { step: 'download', fraction: 1 }),
      overallProgress(steps, { step: 'prepare', fraction: 0.5 }),
      overallProgress(steps, { step: 'segment', fraction: 0.5 }),
      overallProgress(steps, { step: 'segment', fraction: 1 }),
    ];
    for (let i = 1; i < points.length; i++) {
      expect(points[i]).toBeGreaterThanOrEqual(points[i - 1] ?? 0);
    }
    expect(points[0]).toBe(0);
  });

  it('never reaches 100 % before the photo is ready', () => {
    expect(overallProgress(steps, { step: 'segment', fraction: 1 })).toBe(0.99);
    expect(overallProgress(steps, { step: 'ready', fraction: 0 })).toBe(1);
  });

  it('weighs only the steps that apply', () => {
    // Con la calidad lista, todo el peso es de "Quitando el fondo".
    const ready = stepsFor('ready');
    expect(overallProgress(ready, { step: 'segment', fraction: 0.5 })).toBe(
      0.5,
    );
  });
});
