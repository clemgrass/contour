import { t, type Lang } from './i18n';
import { pagePath } from './seo';

// El manifest de la app instalada, uno por idioma, y sus enlaces en el
// <head> (#72, docs/specs/2026-12-03-instalar.md, "Manifest e íconos"). Lo
// escribe el prerender: la app instalada abre en el idioma desde el que se
// instaló, sin redirigir (ADR 0019). No confundir con src/model/manifest.ts.

// El tema claro (`--bg` de tokens.css): el manifest admite un solo color.
const BACKGROUND = '#ffffff';
// `--bg` del tema oscuro: la barra del sistema sigue el tema del equipo con
// `<meta name="theme-color">`, que sí admite `media`.
const DARK_BACKGROUND = '#000000';

// El color de la barra del navegador para cada tema. Con un tema elegido en
// el botón, theme.js y ThemeToggle lo ponen en los dos `meta` (V18).
export const THEME_COLORS = { light: BACKGROUND, dark: DARK_BACKGROUND };

const ICONS = [
  { src: '/icons/icon-192.png', sizes: '192x192', purpose: 'any' },
  { src: '/icons/icon-512.png', sizes: '512x512', purpose: 'any' },
  {
    src: '/icons/icon-maskable-512.png',
    sizes: '512x512',
    purpose: 'maskable',
  },
] as const;

export function manifestPath(
  lang: Lang,
): '/manifest.webmanifest' | '/en/manifest.webmanifest' {
  return lang === 'es' ? '/manifest.webmanifest' : '/en/manifest.webmanifest';
}

export function webManifest(lang: Lang): string {
  const path = pagePath(lang);
  const manifest = {
    id: path,
    start_url: path,
    scope: path,
    lang,
    name: 'Contour',
    short_name: 'Contour',
    description: t(lang).metaDescription,
    display: 'standalone',
    background_color: BACKGROUND,
    theme_color: BACKGROUND,
    icons: ICONS.map((icon) => ({ ...icon, type: 'image/png' })),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

// Rutas fijas, sin texto de la persona: no hace falta escapar.
export function appLinks(lang: Lang): string {
  return [
    `<link rel="manifest" href="${manifestPath(lang)}">`,
    `<meta name="theme-color" content="${BACKGROUND}" media="(prefers-color-scheme: light)">`,
    `<meta name="theme-color" content="${DARK_BACKGROUND}" media="(prefers-color-scheme: dark)">`,
    '<link rel="icon" type="image/png" href="/icons/icon-192.png">',
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
  ].join('\n    ');
}
