import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// Fotos sintéticas y deterministas para Playwright (ADR 0009: datos
// sintéticos; nada de fotos de personas). Un sujeto de color sobre un fondo
// en degradado, de 600 × 400, en los tres formatos que acepta la app. Además,
// `figure.png`: una silueta humana dibujada, de 600 × 800, para el motor real
// (MODNet está hecho para retratos; spec del #50), y `empty.png`, un degradado
// sin sujeto (#51), y `wide.png` (52c). Quedan versionadas en test/fixtures/photos/.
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

  const figure = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 800);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin canvas 2D');
    const background = context.createLinearGradient(0, 0, 0, 800);
    background.addColorStop(0, '#d6e4f0');
    background.addColorStop(1, '#8fa9bf');
    context.fillStyle = background;
    context.fillRect(0, 0, 600, 800);
    // Hombros y torso.
    context.fillStyle = '#34495e';
    context.beginPath();
    context.moveTo(110, 800);
    context.bezierCurveTo(110, 560, 190, 500, 300, 500);
    context.bezierCurveTo(410, 500, 490, 560, 490, 800);
    context.closePath();
    context.fill();
    // Cuello.
    context.fillStyle = '#c68e6a';
    context.fillRect(262, 400, 76, 120);
    // Cabeza.
    context.beginPath();
    context.ellipse(300, 330, 95, 120, 0, 0, Math.PI * 2);
    context.fill();
    // Pelo.
    context.fillStyle = '#3b2a20';
    context.beginPath();
    context.ellipse(300, 260, 102, 70, 0, Math.PI, Math.PI * 2);
    context.fill();
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  const path = fileURLToPath(new URL('figure.png', OUT));
  writeFileSync(path, Buffer.from(figure, 'base64'));
  console.log(`✓ ${path}`);

  // `empty.png`: solo un degradado, sin sujeto, para la máscara vacía
  // (ADR 0024). BiRefNet a 512 no encuentra nada en un degradado (informe del
  // #49: 0,0 % de primer plano).
  const empty = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(600, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin canvas 2D');
    const background = context.createLinearGradient(0, 0, 600, 400);
    background.addColorStop(0, '#d6e4f0');
    background.addColorStop(1, '#8fa9bf');
    context.fillStyle = background;
    context.fillRect(0, 0, 600, 400);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  const emptyPath = fileURLToPath(new URL('empty.png', OUT));
  writeFileSync(emptyPath, Buffer.from(empty, 'base64'));
  console.log(`✓ ${emptyPath}`);

  // `wide.png`: 4000 × 400 (10:1), la silueta de `figure.png` a la mitad,
  // a toda la altura y centrada, sobre el mismo degradado. Con Rápido pasa
  // el tope de píxeles y entra a 2240 × 224, achicada igual que una foto
  // más grande (52c, docs/specs/2026-12-03-tope-rapido.md).
  const wide = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(4000, 400);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Sin canvas 2D');
    const background = context.createLinearGradient(0, 0, 0, 400);
    background.addColorStop(0, '#d6e4f0');
    background.addColorStop(1, '#8fa9bf');
    context.fillStyle = background;
    context.fillRect(0, 0, 4000, 400);
    // La silueta de 600 × 800 a la mitad, en el centro.
    context.translate(1850, 0);
    context.scale(0.5, 0.5);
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
    context.fillStyle = '#3b2a20';
    context.beginPath();
    context.ellipse(300, 260, 102, 70, 0, Math.PI, Math.PI * 2);
    context.fill();
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  });
  const widePath = fileURLToPath(new URL('wide.png', OUT));
  writeFileSync(widePath, Buffer.from(wide, 'base64'));
  console.log(`✓ ${widePath}`);
} finally {
  await browser.close();
}
