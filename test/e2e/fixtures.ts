import { test as base, expect } from '@playwright/test';
import { installCspRecorder, readCspViolations } from './csp.ts';

declare global {
  interface Window {
    __prerendered?: Element | null;
  }
}

// `test` de Playwright que falla ante cualquier violación de la CSP
// (ADR 0009 y 0010), ante un error sin atrapar y ante una hidratación que no
// calza con el HTML del prerender (ADR 0020). Todos los tests de la página lo
// usan.
export const test = base.extend<{ cspViolations: void; pageProblems: void }>({
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        // En producción Svelte solo imprime la URL del aviso.
        if (message.text().includes('hydration_mismatch')) {
          problems.push(message.text());
        }
      });
      // Si falta un marcador del prerender, Svelte descarta el HTML y vuelve
      // a montar sin avisar. Hidratar reutiliza los nodos; montar los
      // reemplaza. Se guarda el primer nodo de #app cuando el documento pasa
      // a `interactive`, antes de que corran los módulos.
      await page.addInitScript(() => {
        document.addEventListener('readystatechange', () => {
          if (document.readyState === 'interactive') {
            window.__prerendered = document.querySelector('#app > *');
          }
        });
      });
      await use();
      // Los tests del aviso al salir cierran la página: ahí ya no hay qué
      // consultar, pero los errores anotados igual cuentan.
      const kept = page.isClosed()
        ? null
        : await page.evaluate(() =>
            window.__prerendered ? window.__prerendered.isConnected : null,
          );
      if (kept === false) {
        problems.push('Svelte no hidrató: volvió a montar sobre el prerender');
      }
      expect(problems, 'La página tuvo errores al cargar').toEqual([]);
    },
    { auto: true },
  ],
  cspViolations: [
    async ({ page }, use) => {
      await installCspRecorder(page);
      await use();
      // Con la página cerrada no se puede leer; esos tests recorren antes el
      // mismo flujo que otros tests sí revisan.
      const violations = page.isClosed() ? [] : await readCspViolations(page);
      const detail = violations
        .map((v) => `- ${v.directive}: ${v.blockedURI} (${v.sourceFile})`)
        .join('\n');
      expect(violations, `La página violó la CSP:\n${detail}`).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
