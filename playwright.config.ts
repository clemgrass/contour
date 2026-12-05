import { defineConfig, devices } from '@playwright/test';

// Nivel 3 de la ADR 0009: la página compilada, servida con las cabeceras de
// `_headers` por `vite preview`. `pnpm verify` compila antes los dos builds;
// aquí no se recompila.
export default defineConfig({
  testDir: 'test/e2e',
  // Un test inestable se arregla, no se reintenta (ADR 0009).
  retries: 0,
  forbidOnly: true,
  fullyParallel: true,
  // El hook corre sin límite de memoria y systemd-oomd mata la terminal entera
  // si la RAM se agota: pocos Chromium a la vez.
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173' },
  // Cualquier reporte de CSP de los dos servidores, también desde un worker,
  // hace fallar la corrida (spec del #50).
  globalTeardown: './test/e2e/global-teardown.ts',
  // Nunca reusar un servidor que ya estaba: podría ser `vite dev` o un build viejo.
  webServer: [
    {
      // El build de pruebas, con FakeSegmenter (`pnpm build:e2e`). Lighthouse
      // CI mide el de producción, en dist/ (decisión del usuario, issue 27).
      command:
        'pnpm exec vite preview --outDir node_modules/.contour-e2e --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
    },
    {
      // El build de producción, con el motor y el modelo reales: lo usa solo
      // el proyecto `engine` (spec del #50).
      command: 'pnpm exec vite preview --outDir dist --port 4174 --strictPort',
      url: 'http://localhost:4174',
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: ['engine/**', 'timing/**'],
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testIgnore: ['engine/**', 'timing/**'],
    },
    {
      name: 'engine',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174' },
      testMatch: 'engine/**/*.spec.ts',
      // Después de los demás: ORT con 4 hilos le quita CPU a los tests que
      // miden tiempos (INP, recomposiciones).
      dependencies: ['desktop', 'mobile'],
    },
    {
      // Los tests que miden tiempos (INP), al final y sin otros navegadores
      // en paralelo: con varios Chromium headless, pintar el cuadro tarda
      // según la carga de la máquina, no según la app (revisión del #78).
      name: 'timing',
      use: { ...devices['Desktop Chrome'] },
      testMatch: 'timing/**/*.spec.ts',
      dependencies: ['desktop', 'mobile', 'engine'],
    },
  ],
});
