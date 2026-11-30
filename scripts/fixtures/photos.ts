import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Fotos sintéticas y deterministas para Playwright (ADR 0009: datos
// sintéticos; nada de fotos de personas). Un sujeto de color sobre un fondo
// en degradado, de 600 × 400, en los tres formatos que acepta la app. Quedan
// versionadas en test/fixtures/photos/.
// Uso: node scripts/fixtures/photos.ts

const OUT = new URL('../../test/fixtures/photos/', import.meta.url);
const FORMATS = [
  ['photo.png', 'image/png'],
  ['photo.jpg', 'image/jpeg'],
  ['photo.webp', 'image/webp'],
] as const;

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [name, type] of FORMATS) {
    const base64 = await page.evaluate(async (mime) => {
      const canvas = new OffscreenCanvas(600, 400);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Sin canvas 2D');
      const background = context.createLinearGradient(0, 0, 600, 400);
      background.addColorStop(0, '#2c3e50');
      background.addColorStop(1, '#4ca1af');
      context.fillStyle = background;
      context.fillRect(0, 0, 600, 400);
      context.fillStyle = '#f5b041';
      context.beginPath();
      context.ellipse(300, 210, 120, 150, 0, 0, Math.PI * 2);
      context.fill();
      const blob = await canvas.convertToBlob({ type: mime, quality: 0.85 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      return btoa(binary);
    }, type);
    const path = fileURLToPath(new URL(name, OUT));
    writeFileSync(path, Buffer.from(base64, 'base64'));
    console.log(`✓ ${path}`);
  }
} finally {
  await browser.close();
}
