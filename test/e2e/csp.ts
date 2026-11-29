import type { Page } from '@playwright/test';

// Registra las violaciones de la CSP de una página (ADR 0010). Escucha dos
// fuentes: el evento `securitypolicyviolation` del documento y los errores de
// consola que menciona Chromium, que también cubren lo que pasa en workers.

export interface CspViolation {
  directive: string;
  blockedURI: string;
  sourceFile: string;
}

declare global {
  interface Window {
    __cspViolations?: CspViolation[];
  }
}

const fromConsole = new WeakMap<Page, CspViolation[]>();

export async function installCspRecorder(page: Page): Promise<void> {
  const list: CspViolation[] = [];
  fromConsole.set(page, list);
  page.on('console', (message) => {
    const text = message.text();
    if (
      message.type() === 'error' &&
      /Content Security Policy|Trusted Type/i.test(text)
    ) {
      list.push({ directive: 'console', blockedURI: '', sourceFile: text });
    }
  });
  await page.addInitScript(() => {
    const violations: CspViolation[] = [];
    window.__cspViolations = violations;
    document.addEventListener('securitypolicyviolation', (event) => {
      violations.push({
        directive: event.effectiveDirective,
        blockedURI: event.blockedURI,
        sourceFile: event.sourceFile,
      });
    });
  });
}

export async function readCspViolations(page: Page): Promise<CspViolation[]> {
  const fromPage = await page.evaluate(() => window.__cspViolations ?? []);
  return [...fromPage, ...(fromConsole.get(page) ?? [])];
}
