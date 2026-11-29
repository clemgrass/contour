import { test as base, expect } from '@playwright/test';
import { installCspRecorder, readCspViolations } from './csp.ts';

// `test` de Playwright que falla ante cualquier violación de la CSP
// (ADR 0009 y 0010). Todos los tests de la página lo usan.
export const test = base.extend<{ cspViolations: void }>({
  cspViolations: [
    async ({ page }, use) => {
      await installCspRecorder(page);
      await use();
      const violations = await readCspViolations(page);
      const detail = violations
        .map((v) => `- ${v.directive}: ${v.blockedURI} (${v.sourceFile})`)
        .join('\n');
      expect(violations, `La página violó la CSP:\n${detail}`).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
