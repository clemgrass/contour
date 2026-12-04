import type { Page } from '@playwright/test';

// Suma de los saltos de layout desde que cargó la página (CLS, ADR 0011).
export function layoutShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            total += (entry as PerformanceEntry & { value: number }).value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => resolve(total), 300);
      }),
  );
}

// Como `layoutShift`, pero solo los saltos en que algo se movió en vertical
// o cambió de alto. Deja fuera el cambio de ancho del texto cuando Figtree
// llega tarde y reemplaza a la de respaldo: con la máquina cargada pasa 1 de
// cada 80 cargas, y no lo causa lo que se prueba (#80, verify).
export function verticalShift(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & {
              value: number;
              sources: {
                previousRect: DOMRectReadOnly;
                currentRect: DOMRectReadOnly;
              }[];
            };
            const vertical = shift.sources.some(
              ({ previousRect: before, currentRect: after }) =>
                before.y !== after.y || before.height !== after.height,
            );
            if (vertical) total += shift.value;
          }
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => resolve(total), 300);
      }),
  );
}
