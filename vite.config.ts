import { defineConfig } from 'vitest/config';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { previewHeaders } from './scripts/headers.ts';

export default defineConfig({
  plugins: [svelte(), previewHeaders()],
  test: {
    // Nivel 1 de la ADR 0009. Los tests de navegador llegan con el issue 5.
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
  },
});
