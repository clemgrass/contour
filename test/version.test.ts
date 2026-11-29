import { describe, expect, it } from 'vitest';
import { resolveCommit } from '../scripts/version.ts';

const SHA = '0123456789abcdef0123456789abcdef01234567';
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98';

const gitReturning = (value: string) => () => value;
const gitNeverCalled = () => {
  throw new Error('no debía llamar a git');
};

describe('resolveCommit', () => {
  it('uses WORKERS_CI_COMMIT_SHA when present', () => {
    expect(resolveCommit({ WORKERS_CI_COMMIT_SHA: SHA }, gitNeverCalled)).toBe(
      SHA,
    );
  });

  it('falls back to git', () => {
    expect(resolveCommit({}, gitReturning(`${OTHER}\n`))).toBe(OTHER);
  });

  it('ignores an empty WORKERS_CI_COMMIT_SHA', () => {
    expect(
      resolveCommit({ WORKERS_CI_COMMIT_SHA: '' }, gitReturning(OTHER)),
    ).toBe(OTHER);
  });

  it('rejects an invalid commit from WORKERS_CI_COMMIT_SHA', () => {
    expect(() =>
      resolveCommit({ WORKERS_CI_COMMIT_SHA: 'abc' }, gitNeverCalled),
    ).toThrow(/WORKERS_CI_COMMIT_SHA/);
  });

  it('rejects an empty commit from git', () => {
    expect(() => resolveCommit({}, gitReturning(''))).toThrow(/git/);
  });

  it('rejects an uppercase commit', () => {
    expect(() =>
      resolveCommit(
        { WORKERS_CI_COMMIT_SHA: SHA.toUpperCase() },
        gitNeverCalled,
      ),
    ).toThrow(/40 caracteres/);
  });
});
