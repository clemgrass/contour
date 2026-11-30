import { defineConfig } from 'eslint/config';
import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';

export default defineConfig(
  // Los fixtures tienen imports prohibidos a propósito (test/zones.test.ts).
  {
    ignores: [
      'dist/',
      'test/fixtures/',
      // Salidas de Playwright y Lighthouse CI.
      '.lighthouseci/',
      'playwright-report/',
      'test-results/',
    ],
  },
  js.configs.recommended,
  ts.configs.recommendedTypeChecked,
  svelte.configs.recommended,
  svelte.configs.prettier,
  {
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
        // Igual para .ts y .svelte: el parser de TypeScript es un singleton.
        extraFileExtensions: ['.svelte'],
      },
    },
  },
  {
    // Los módulos con runas (`.svelte.ts`) también los lee el parser de
    // Svelte: necesitan el de TypeScript igual que los componentes.
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser } },
    rules: {
      // Sin lang="ts", svelte-check trata el componente como JS y quien lo
      // importa recibe un error TS7016 difícil de entender (ADR 0005).
      'svelte/block-lang': [
        'error',
        { enforceScriptPresent: true, script: 'ts' },
      ],
    },
  },
  {
    // Archivos de config: corren en Node y no están en tsconfig.json.
    files: ['**/*.js', '**/*.cjs'],
    extends: [ts.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },
);
