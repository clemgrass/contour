import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { offlineCacheName, precacheList } from '../scripts/offline.ts';

// La lista que guarda el service worker sin conexión y el nombre de su caché
// (#53, docs/specs/2026-12-03-sin-conexion.md, "Qué guarda").

describe('precacheList', () => {
  it('keeps the pages, theme.js and the assets, and nothing else', () => {
    expect(
      precacheList([
        'index.html',
        'en/index.html',
        'theme.js',
        'assets/index-Ab.js',
        'assets/ort-wasm-simd-threaded-Cd.wasm',
        'modelo/abc/0.bin',
        'version.json',
        'robots.txt',
        'sitemap.xml',
        'og-es.png',
        '_headers',
        'sw.js',
      ]),
    ).toEqual([
      '/',
      '/assets/index-Ab.js',
      '/assets/ort-wasm-simd-threaded-Cd.wasm',
      '/en/',
      '/theme.js',
    ]);
  });
});

describe('offlineCacheName', () => {
  it('names the cache after the list', () => {
    const list = ['/', '/assets/a.js'];
    expect(offlineCacheName(list)).toMatch(/^contour-offline-[0-9a-f]{12}$/);
    expect(offlineCacheName([...list])).toBe(offlineCacheName(list));
    expect(offlineCacheName(['/', '/assets/b.js'])).not.toBe(
      offlineCacheName(list),
    );
  });
});

describe('sw.ts', () => {
  const source = readFileSync('src/ui/offline/sw.ts', 'utf8');

  // `addAll` es atómico: si un archivo falla, no queda un caché a medias.
  it('saves the whole list in a single addAll', () => {
    expect(source.match(/\.addAll\(/g)).toHaveLength(1);
  });

  // Una pestaña vieja nunca pierde sus archivos a mitad de uso.
  it('never takes over open tabs', () => {
    // Llamadas, no menciones: el comentario de sw.ts explica por qué no están.
    expect(source).not.toMatch(/skipWaiting\(|clients\.claim\(/);
  });
});
