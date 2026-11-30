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

// Producción abre con Rápido; Normal y Máximo detalle llegan en el #51
// (decisión del usuario, 2026-11-30).
test('enables picking in production', () => {
  const html = readFileSync(join(PRODUCTION, 'index.html'), 'utf8');
  expect(pickButton(html)).not.toBe('');
  expect(pickButton(html)).not.toContain('disabled');
});

test('marks Normal and Maximum detail as coming soon in production', () => {
  const html = readFileSync(join(PRODUCTION, 'index.html'), 'utf8');
  expect(html.match(/Muy pronto/g)).toHaveLength(2);
  const radios = [...html.matchAll(/<input[^>]*name="quality"[^>]*>/g)].map(
    ([tag]) => tag,
  );
  expect(radios).toHaveLength(3);
  expect(radios.filter((tag) => /\sdisabled/.test(tag))).toHaveLength(2);
  expect(radios.find((tag) => tag.includes('value="fast"'))).toMatch(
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
