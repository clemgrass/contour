import { mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

// Genera los íconos de la app desde scripts/icons/template.html (#72,
// docs/specs/2026-12-03-instalar.md, "Manifest e íconos"). Quedan versionados
// en public/icons/: el build no los regenera.
// Uso: node scripts/icons.ts

const TEMPLATE = new URL('./icons/template.html', import.meta.url);
const OUT = new URL('../public/icons/', import.meta.url);

// `logo` es el diámetro del círculo como fracción del lado. El maskable deja
// el logo dentro de la zona segura (un círculo del 80 %), porque Android lo
// recorta con la forma que elija.
const ICONS = [
  { file: 'icon-192.png', side: 192, logo: 0.6 },
  { file: 'icon-512.png', side: 512, logo: 0.6 },
  { file: 'icon-maskable-512.png', side: 512, logo: 0.5 },
  { file: 'apple-touch-icon.png', side: 180, logo: 0.6 },
] as const;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const { file, side, logo } of ICONS) {
    const page = await browser.newPage({
      viewport: { width: side, height: side },
    });
    const url = new URL(pathToFileURL(fileURLToPath(TEMPLATE)));
    url.searchParams.set('logo', String(logo));
    await page.goto(url.href);
    const path = fileURLToPath(new URL(file, OUT));
    await page.screenshot({ path });
    await page.close();
    console.log(`✓ ${path}`);
  }
} finally {
  await browser.close();
}
