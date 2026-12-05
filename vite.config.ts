import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { previewHeaders } from './scripts/headers.ts';
import { buildCommit, versionFile } from './scripts/version.ts';

export default defineConfig({
  plugins: [svelte(), previewHeaders(), versionFile()],
  // El commit para "Copiar diagnóstico" (#78), el mismo de version.json.
  define: { __APP_COMMIT__: JSON.stringify(buildCommit()) },
  // Dos plantillas (#80): el inicio y la privacidad. La de privacidad no
  // carga la app; scripts/prerender.ts la llena por idioma y la borra.
  input: { index: 'index.html', privacy: 'privacy.html' },
  // El worker del motor carga ORT con import(): los workers IIFE no lo admiten.
  worker: { format: 'es' },
  build: {
    // Lista lo que de verdad queda en el bundle; la usa
    // scripts/check-licenses.ts (ADR 0003).
    license: { fileName: '.vite/license.json' },
  },
  test: {
    projects: [
      {
        // Nivel 1 de la ADR 0009: lógica pura en Node. Lo corre `pnpm check`.
        extends: true,
        test: {
          name: 'node',
          include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
          exclude: ['**/*.browser.test.ts', '**/node_modules/**'],
          environment: 'node',
        },
      },
      {
        // Nivel 2 de la ADR 0009: `*.browser.test.ts` corre en Chromium.
        // Lo corre `pnpm verify`.
        extends: true,
        test: {
          name: 'browser',
          include: ['src/**/*.browser.test.ts'],
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});
