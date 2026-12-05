import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

// La carga externa de los tests de tiempos (test/e2e/timing/painter.ts) no
// arranca con argumentos que no sirven: lo dice y sale.
// Sin navegadores instalados a la vista, el test nunca abre Chromium aunque
// el script no valide.
const run = (...args: string[]) =>
  spawnSync(process.execPath, ['test/e2e/timing/painter.ts', ...args], {
    encoding: 'utf8',
    timeout: 10_000,
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: '/nonexistent' },
  });

const USAGE = 'Uso: node test/e2e/timing/painter.ts [páginas] [segundos]';

describe('painter.ts', () => {
  it.each([['tres'], ['0'], ['2.5'], ['3', '-5'], ['3', 'x']])(
    'rejects %s with the usage line',
    (...args: string[]) => {
      const result = run(...args);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(USAGE);
    },
  );

  it('accepts whole positive numbers', () => {
    // Pasa la validación y llega a abrir Chromium, que aquí no existe.
    const result = run('1', '1');
    expect(result.stderr).not.toContain(USAGE);
    expect(result.stderr).toContain('Executable');
  });
});
