import { chromium } from '@playwright/test';

// Carga externa para probar los tests de tiempos (#69): páginas de Chromium
// headless que pintan sin parar, como otro navegador al lado.
//
// Uso, desde la raíz del proyecto y con el build e2e listo:
//   node test/e2e/timing/painter.ts [páginas=3] [segundos=150] &
//   pnpm exec playwright test --project timing --no-deps
//
// Con esta carga, la presentación del cuadro sube a 200 ms o más; la medida
// del hilo principal no debería moverse.

const pages = Number(process.argv[2] ?? 3);
const seconds = Number(process.argv[3] ?? 150);

const browser = await chromium.launch();
for (let i = 0; i < pages; i++) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
  });
  await page.setContent(`<canvas id="c" width="1280" height="860"></canvas>
<script>
  const g = document.getElementById('c').getContext('2d');
  let t = 0;
  (function paint() {
    for (let k = 0; k < 400; k++) {
      g.fillStyle = 'hsl(' + ((t + k) % 360) + ', 80%, 50%)';
      g.fillRect(Math.random() * 1280, Math.random() * 860, 120, 120);
    }
    t++;
    requestAnimationFrame(paint);
  })();
</script>`);
}
await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
await browser.close();
