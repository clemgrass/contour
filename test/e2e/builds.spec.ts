import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

// Revisa los dos builds en disco, sin navegador. Playwright corre contra el
// build de pruebas; este archivo confirma que producción no cambió.
const PRODUCTION = 'dist';
const E2E = 'node_modules/.contour-e2e';

const pickButton = (html: string) =>
  /<button[^>]*class="btn primary[^"]*"[^>]*>/.exec(html)?.[0] ?? '';

// Solo leen archivos: basta una vez, no una por proyecto.
test.beforeEach(() => {
  test.skip(test.info().project.name !== 'desktop', 'Se revisa una sola vez');
});

test('keeps picking disabled in production', () => {
  const html = readFileSync(join(PRODUCTION, 'index.html'), 'utf8');
  expect(pickButton(html)).toContain('disabled');
  expect(html).toContain('Muy pronto');
});

test('enables picking in the e2e build', () => {
  const html = readFileSync(join(E2E, 'index.html'), 'utf8');
  expect(pickButton(html)).not.toBe('');
  expect(pickButton(html)).not.toContain('disabled');
  expect(html).not.toContain('Muy pronto');
});
