import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { en } from '../src/ui/i18n/en.ts';
import { es } from '../src/ui/i18n/es.ts';

// Genera las imágenes de Open Graph, una por idioma, desde
// scripts/og/template.html (docs/specs/2026-11-29-pantalla-vacia.md). Quedan
// versionadas en public/: el build no las regenera.
// Uso: node scripts/og.ts

const TEMPLATE = new URL('./og/template.html', import.meta.url);
const OUT = new URL('../public/', import.meta.url);

const PAGES = [
  { lang: 'es', messages: es },
  { lang: 'en', messages: en },
] as const;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
  });
  for (const { lang, messages } of PAGES) {
    const url = new URL(pathToFileURL(fileURLToPath(TEMPLATE)));
    url.searchParams.set('lang', lang);
    url.searchParams.set('title', messages.heroTitle);
    url.searchParams.set('lead', messages.heroLead);
    await page.goto(url.href);
    await page.evaluate(() => document.fonts.ready);
    const path = fileURLToPath(new URL(`og-${lang}.png`, OUT));
    await page.screenshot({ path });
    console.log(`✓ ${path}`);
  }
} finally {
  await browser.close();
}
