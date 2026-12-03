import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

// Memoria de la pestaña con Rápido y el motor real, para una foto del tamaño
// pedido (52c, docs/specs/2026-12-03-tope-rapido.md). La foto es sintética: la
// silueta de `figure.png` sin el pelo, lo más grande que cabe, sobre un
// degradado.
//
// Dos medidas:
// - **Pico de RSS del renderer** (`VmHWM` en /proc, solo Linux): la métrica
//   del presupuesto de RAM de la ADR 0015. Incluye todo lo que pasó por el
//   proceso: la foto decodificada, los canvas, los workers y el wasm de ORT.
// - `performance.measureUserAgentSpecificMemory()`: la página y sus workers
//   al terminar, sin el resto del proceso. No sirve para el presupuesto, pero
//   muestra cuánto queda retenido. Pide la página aislada (COOP y COEP).
//
// Uso, con `pnpm build` y `pnpm exec vite preview --outDir dist --port 4174`
// corriendo:
//   node scripts/measure-memory.ts <ancho> <alto>
// Correrlo con límite de memoria (systemd-run ... -p MemoryMax=3G).

const [width, height] = process.argv.slice(2).map(Number);
if (!width || !height) {
  console.error('Uso: node scripts/measure-memory.ts <ancho> <alto>');
  process.exit(1);
}
const URL = 'http://localhost:4174/';

// El Chromium completo: `chrome-headless-shell` no trae
// measureUserAgentSpecificMemory.
const browser = await chromium.launch({ channel: 'chromium' });

// El mayor `VmHWM` (pico de RSS) entre los procesos renderer: con una sola
// página, es el de la pestaña.
async function rendererPeak(): Promise<number> {
  const cdp = await browser.newBrowserCDPSession();
  const { processInfo } = (await cdp.send('SystemInfo.getProcessInfo')) as {
    processInfo: { type: string; id: number }[];
  };
  let peak = 0;
  for (const { type, id } of processInfo) {
    if (type !== 'renderer') continue;
    const status = readFileSync(`/proc/${id}/status`, 'utf8');
    const kb = Number(/^VmHWM:\s+(\d+) kB$/m.exec(status)?.[1] ?? 0);
    peak = Math.max(peak, kb * 1024);
  }
  if (peak === 0) throw new Error('No encontré el proceso renderer.');
  return peak;
}

try {
  const page = await browser.newPage();
  await page.goto(URL);
  if (!(await page.evaluate(() => crossOriginIsolated))) {
    throw new Error('La página no está aislada: no se puede medir.');
  }
  const measure = () =>
    page.evaluate(async () => {
      // No está en los tipos de TS: es solo de Chromium.
      const memory = performance as unknown as {
        measureUserAgentSpecificMemory: () => Promise<{ bytes: number }>;
      };
      return (await memory.measureUserAgentSpecificMemory()).bytes;
    });

  const base64 = await page.evaluate(
    async ({ w, h }) => {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Sin canvas 2D');
      const background = context.createLinearGradient(0, 0, 0, h);
      background.addColorStop(0, '#d6e4f0');
      background.addColorStop(1, '#8fa9bf');
      context.fillStyle = background;
      context.fillRect(0, 0, w, h);
      // La silueta de 600 × 800 de `figure.png`, lo más grande que cabe,
      // centrada y apoyada abajo.
      const scale = Math.min(h / 800, w / 600);
      context.translate((w - 600 * scale) / 2, h - 800 * scale);
      context.scale(scale, scale);
      context.fillStyle = '#34495e';
      context.beginPath();
      context.moveTo(110, 800);
      context.bezierCurveTo(110, 560, 190, 500, 300, 500);
      context.bezierCurveTo(410, 500, 490, 560, 490, 800);
      context.closePath();
      context.fill();
      context.fillStyle = '#c68e6a';
      context.fillRect(262, 400, 76, 120);
      context.beginPath();
      context.ellipse(300, 330, 95, 120, 0, 0, Math.PI * 2);
      context.fill();
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    },
    { w: width, h: height },
  );

  const before = await measure();
  await page.getByRole('radio', { name: /^Rápido/ }).check();
  await page
    .locator('main input[type="file"]')
    .first()
    .setInputFiles({
      name: `medida-${width}x${height}.png`,
      mimeType: 'image/png',
      buffer: Buffer.from(base64, 'base64'),
    });
  // Lista o con error: en los dos casos la inferencia ya corrió.
  const done = page.getByRole('button', { name: 'Descargar PNG' });
  const failed = page.getByRole('alert');
  await done.or(failed).first().waitFor({ timeout: 180_000 });
  const outcome = (await done.isVisible()) ? 'lista' : await failed.innerText();
  const after = await measure();
  const peak = await rendererPeak();

  const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(0);
  console.log(`Foto ${width}×${height}: ${outcome}`);
  console.log(`Pico de RSS del renderer: ${mb(peak)} MB`);
  console.log(`Página y workers antes de elegir la foto: ${mb(before)} MB`);
  console.log(`Página y workers después de procesarla: ${mb(after)} MB`);
} finally {
  await browser.close();
}
