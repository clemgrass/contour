import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// ADR 0018: el modelo se guarda sin `navigator.storage.persist()`.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

it('never asks for persistent storage', () => {
  const offenders = files('src').filter((file) =>
    readFileSync(file, 'utf8').includes('storage.persist'),
  );
  expect(offenders).toEqual([]);
});
