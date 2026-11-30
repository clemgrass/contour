import { expect, test } from '@playwright/test';
import { readCspReports } from './csp-reports.ts';

// Prueba que el detector de CSP con `report-uri` ve dentro de un worker. Usa
// el `test` de Playwright y no el de fixtures.ts, porque la violación es a
// propósito.

test('detects a CSP violation inside a worker', async ({ page, baseURL }) => {
  test.skip(test.info().project.name !== 'desktop', 'Basta una vez');
  await page.goto('/');
  await page.evaluate(() => {
    const trustedTypes = (
      window as unknown as {
        trustedTypes: {
          createPolicy(
            name: string,
            rules: { createScriptURL: (url: string) => string },
          ): { createScriptURL(url: string): string };
        };
      }
    ).trustedTypes;
    const policy = trustedTypes.createPolicy('default', {
      createScriptURL: (url) => url,
    });
    new Worker(policy.createScriptURL('/__csp-probe-worker.js'));
  });
  await expect
    .poll(async () =>
      (await readCspReports(baseURL ?? '')).filter(
        (report) =>
          report['blocked-uri']?.includes('contour-csp-probe') &&
          report['effective-directive'] === 'connect-src',
      ),
    )
    .toHaveLength(1);
});
