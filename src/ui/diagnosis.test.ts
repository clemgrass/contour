import { describe, expect, it } from 'vitest';
import { APP_COMMIT, diagnosis, type DiagnosisInput } from './diagnosis';

const COMMIT = 'a'.repeat(40);

function input(over: Partial<DiagnosisInput> = {}): DiagnosisInput {
  return {
    commit: COMMIT,
    userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140',
    isolated: true,
    threads: 4,
    hardwareConcurrency: 8,
    deviceMemory: 4,
    quality: 'normal',
    qualityState: 'ready',
    error: 'unexpected',
    cause: null,
    photo: { width: 1200, height: 800, bytes: 1234 },
    name: 'foto.png',
    ...over,
  };
}

describe('diagnosis', () => {
  it('lists every field in order, one per line', () => {
    const cause = new Error('boom');
    cause.stack = 'Error: boom\n    at segment (worker.js:1:2)';
    expect(diagnosis(input({ cause })).split('\n')).toEqual([
      `version: ${COMMIT}`,
      'browser: Mozilla/5.0 (X11; Linux x86_64) Chrome/140',
      'crossOriginIsolated: true',
      'threads: 4',
      'hardwareConcurrency: 8',
      'deviceMemory: 4',
      'quality: normal (ready)',
      'error: unexpected',
      'message: boom',
      'stack: Error: boom',
      '    at segment (worker.js:1:2)',
      'photo: 1200x800, 1234 bytes',
    ]);
  });

  it('leaves out message and stack without a cause', () => {
    const text = diagnosis(input({ error: 'integrity-failed' }));
    expect(text).toContain('error: integrity-failed\nphoto: ');
    expect(text).not.toContain('message:');
    expect(text).not.toContain('stack:');
  });

  it('says what is unknown', () => {
    const text = diagnosis(
      input({
        threads: null,
        hardwareConcurrency: null,
        deviceMemory: null,
        qualityState: 'not loaded',
        isolated: false,
        photo: { width: null, height: null, bytes: 1234 },
      }),
    );
    expect(text).toContain('threads: not loaded');
    expect(text).toContain('hardwareConcurrency: unknown');
    expect(text).toContain('deviceMemory: unknown');
    expect(text).toContain('quality: normal (not loaded)');
    expect(text).toContain('crossOriginIsolated: false');
    expect(text).toContain('photo: ?x?, 1234 bytes');
  });

  it('writes a cause that is not an Error as text, without stack', () => {
    const text = diagnosis(input({ cause: 'cadena' }));
    expect(text).toContain('message: cadena');
    expect(text).not.toContain('stack:');
  });

  it('writes a plain object cause as JSON', () => {
    expect(diagnosis(input({ cause: { code: 5 } }))).toContain(
      'message: {"code":5}',
    );
  });

  it('never includes the photo name, not even inside the error', () => {
    const name = 'retrato de Ana.jpg';
    const cause = new Error(`falló retrato de Ana.jpg y retrato de Ana`);
    cause.stack = `Error: falló retrato de Ana.jpg\n    at decode (retrato de Ana:1)`;
    const text = diagnosis(input({ name, cause }));
    expect(text).not.toContain('retrato de Ana');
    expect(text).toContain('message: falló [foto] y [foto]');
    expect(text).toContain('at decode ([foto]:1)');
  });

  // Solo el mensaje y el stack vienen de afuera: las demás líneas las arma
  // la app y nunca traen el nombre (revisión final).
  it('keeps the fixed lines intact with a short name', () => {
    const cause = new Error('falló 1.jpg');
    const text = diagnosis(
      input({
        name: '1.jpg',
        commit: '1'.repeat(40),
        photo: { width: 1200, height: 1600, bytes: 1048576 },
        cause,
      }),
    );
    expect(text).toContain(`version: ${'1'.repeat(40)}\n`);
    expect(text).toContain('photo: 1200x1600, 1048576 bytes');
    expect(text).toContain('message: falló [foto]');
  });

  it('keeps the keys intact when the name is a key', () => {
    const text = diagnosis(input({ name: 'photo.png' }));
    expect(text).toContain('\nphoto: 1200x800, 1234 bytes');
  });

  it('does not erase text when the name is empty or has no stem', () => {
    const cause = new Error('boom');
    expect(diagnosis(input({ name: '', cause }))).toContain('message: boom');
    expect(diagnosis(input({ name: '.jpg', cause }))).toContain(
      'message: boom',
    );
  });

  it('knows the commit of this build', () => {
    expect(APP_COMMIT).toMatch(/^[0-9a-f]{40}$/);
  });
});
