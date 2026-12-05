import { describe, expect, it } from 'vitest';
import { en } from './i18n/en';
import { es } from './i18n/es';
import {
  appLinks,
  manifestPath,
  THEME_COLORS,
  webManifest,
} from './web-manifest';
import themeScript from '../../public/theme.js?raw';

// El manifest de la app, uno por idioma, y sus enlaces en el <head> (#72,
// docs/specs/2026-12-03-instalar.md, "Manifest e íconos").

const ICONS = [
  {
    src: '/icons/icon-192.png',
    sizes: '192x192',
    type: 'image/png',
    purpose: 'any',
  },
  {
    src: '/icons/icon-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'any',
  },
  {
    src: '/icons/icon-maskable-512.png',
    sizes: '512x512',
    type: 'image/png',
    purpose: 'maskable',
  },
];

describe('webManifest', () => {
  it('opens the Spanish page', () => {
    expect(JSON.parse(webManifest('es'))).toEqual({
      id: '/',
      start_url: '/',
      scope: '/',
      lang: 'es',
      name: 'Contour',
      short_name: 'Contour',
      description: es.metaDescription,
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#ffffff',
      icons: ICONS,
    });
  });

  it('opens the English page in English', () => {
    expect(JSON.parse(webManifest('en'))).toMatchObject({
      id: '/en/',
      start_url: '/en/',
      scope: '/en/',
      lang: 'en',
      description: en.metaDescription,
      icons: ICONS,
    });
  });
});

describe('appLinks', () => {
  it.each([
    ['es', '/manifest.webmanifest'],
    ['en', '/en/manifest.webmanifest'],
  ] as const)('links the %s manifest at %s', (lang, path) => {
    expect(manifestPath(lang)).toBe(path);
    expect(appLinks(lang)).toContain(`<link rel="manifest" href="${path}">`);
  });

  // El manifest admite un solo color; la barra del sistema sigue el tema del
  // equipo con estas dos (revisión final).
  it('colors the system bar with the light and dark backgrounds', () => {
    const head = appLinks('es');
    expect(head).toContain(
      '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">',
    );
    expect(head).toContain(
      '<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">',
    );
  });

  it('links the favicon and the iPhone icon', () => {
    const head = appLinks('es');
    expect(head).toContain(
      '<link rel="icon" type="image/png" href="/icons/icon-192.png">',
    );
    expect(head).toContain(
      '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
    );
  });
});

// theme.js es un script clásico, fuera del bundle: repite los colores de la
// barra del navegador. Tienen que ser los mismos (auditoría visual, V18).
describe('theme.js', () => {
  it('uses the same browser bar colors as the manifest', () => {
    expect(themeScript).toContain(`light: '${THEME_COLORS.light}'`);
    expect(themeScript).toContain(`dark: '${THEME_COLORS.dark}'`);
  });
});
