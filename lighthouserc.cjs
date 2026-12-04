// Lighthouse CI: presupuesto 1 de la ADR 0011, medido con el preset móvil
// por defecto. Solo se corre `lhci collect` y `lhci assert`: nunca `upload`
// ni `autorun`, para que ningún reporte salga del equipo (ADR 0007).
// eslint-disable-next-line @typescript-eslint/no-require-imports -- lhci carga esta config con require(), así que es CommonJS.
const { chromium } = require('playwright');

module.exports = {
  ci: {
    collect: {
      // El servidor estático de lhci comprime con gzip: mide tamaños comprimidos.
      staticDistDir: './dist',
      numberOfRuns: 3,
      // El mismo Chromium de Playwright: no depende del Chrome de la máquina.
      chromePath: chromium.executablePath(),
      // Lighthouse trae Sentry; sin esto puede preguntar si reporta errores.
      settings: { enableErrorReporting: false },
    },
    assert: {
      aggregationMethod: 'median',
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
        // Sin interacción, Lighthouse no mide INP: TBT es su sustituto de laboratorio.
        'total-blocking-time': ['error', { maxNumericValue: 200 }],
        // Lighthouse no suma tipos: JS + CSS juntos lo revisa scripts/check-size.ts.
        'resource-summary:script:size': ['error', { maxNumericValue: 102400 }],
        'resource-summary:stylesheet:size': [
          'error',
          { maxNumericValue: 102400 },
        ],
        'resource-summary:font:size': ['error', { maxNumericValue: 61440 }],
        // SEO = 100 en el inicio y en la privacidad, en los dos idiomas: lhci
        // mide cada HTML de dist/ (docs/specs/2026-11-29-seo.md, #80).
        'categories:seo': ['error', { minScore: 1 }],
      },
    },
  },
};
