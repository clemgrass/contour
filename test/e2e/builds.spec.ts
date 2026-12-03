import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// Revisa los dos builds en disco, sin navegador. Playwright corre contra el
// build de pruebas; este archivo confirma que producción no cambió.
const PRODUCTION = 'dist';
const E2E = 'node_modules/.contour-e2e';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const containing = (dir: string, text: string) =>
  files(dir).filter((file) => readFileSync(file, 'latin1').includes(text));

const pickButton = (html: string) =>
  /<button[^>]*class="btn primary[^"]*"[^>]*>/.exec(html)?.[0] ?? '';

// Solo leen archivos: basta una vez, no una por proyecto.
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Se revisa una sola vez');
});

test('enables picking in production', () => {
  const html = readFileSync(join(PRODUCTION, 'index.html'), 'utf8');
  expect(pickButton(html)).not.toBe('');
  expect(pickButton(html)).not.toContain('disabled');
});

// Desde el #51 están las tres calidades, y Normal viene elegida antes de
// conocer el equipo (prerender).
test('offers every quality in production', () => {
  const html = readFileSync(join(PRODUCTION, 'index.html'), 'utf8');
  expect(html).not.toContain('Muy pronto');
  // Por el valor: el `name` del grupo es un id único (#46).
  const radios = [
    ...html.matchAll(/<input[^>]*value="(?:fast|normal|detail)"[^>]*>/g),
  ].map(([tag]) => tag);
  expect(radios).toHaveLength(3);
  expect(radios.filter((tag) => /\sdisabled/.test(tag))).toEqual([]);
  expect(radios.find((tag) => tag.includes('value="normal"'))).toMatch(
    /\schecked/,
  );
});

test('enables picking in the e2e build', () => {
  const html = readFileSync(join(E2E, 'index.html'), 'utf8');
  expect(pickButton(html)).not.toBe('');
  expect(pickButton(html)).not.toContain('disabled');
  expect(html).not.toContain('Muy pronto');
});

// La marca de FakeSegmenter (src/segmentation/fake/): el fake nunca entra
// al build de producción (spec de la app, "La interfaz Segmenter").
test('ships the fake only in the e2e build', () => {
  expect(containing(PRODUCTION, 'contour-fake-segmenter')).toEqual([]);
  expect(containing(E2E, 'contour-fake-segmenter')).not.toEqual([]);
});
