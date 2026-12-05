// Carga externa para probar los tests de tiempos (#69): páginas de Chromium
// headless que pintan sin parar, como otro navegador al lado.
//
// Uso, desde la raíz del proyecto y con el build e2e listo:
//   node test/e2e/timing/painter.ts [páginas=3] [segundos=150] &
//   pnpm exec playwright test --project timing --no-deps
//
// Con esta carga, la presentación del cuadro sube a 200 ms o más; la medida
// del hilo principal no debería moverse.

// Módulo sin imports estáticos: el `await` de primer nivel lo necesita.
export {};

// Un entero positivo, o el valor por defecto si no viene.
function count(arg: string | undefined, fallback: number): number {
  const value = Number(arg ?? fallback);
  if (Number.isInteger(value) && value > 0) return value;
  console.error('Uso: node test/e2e/timing/painter.ts [páginas] [segundos]');
  process.exit(1);
}

const pages = count(process.argv[2], 3);
const seconds = count(process.argv[3], 150);

// Después de validar: un argumento malo sale sin cargar Playwright.
const { chromium } = await import('@playwright/test');

// Las señales las maneja el script: Playwright cierra el navegador, pero el
// temporizador dejaba vivo a Node.
const browser = await chromium.launch({
  handleSIGINT: false,
  handleSIGTERM: false,
});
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
// Termina al cumplirse el tiempo o con Ctrl+C o `kill`.
await new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, seconds * 1000);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      clearTimeout(timer);
      resolve();
    });
  }
});
await browser.close();
