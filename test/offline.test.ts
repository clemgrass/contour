import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  fileOf,
  offlineCacheName,
  precacheList,
} from '../scripts/offline.ts';

// La lista que guarda el service worker sin conexión y el nombre de su caché
// (#53, docs/specs/2026-12-03-sin-conexion.md, "Qué guarda").

describe('precacheList', () => {
  it('keeps the pages, theme.js, the assets and the licenses, and nothing else', () => {
    expect(
      precacheList([
        'index.html',
        'en/index.html',
        'theme.js',
        'licencias.txt',
        'privacidad/index.html',
        'en/privacy/index.html',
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
      '/en/privacy/',
      '/licencias.txt',
      '/privacidad/',
      '/theme.js',
    ]);
  });
});

// Cada URL de la lista se lee de un archivo de outDir para el nombre de la
// caché. Una página en una carpeta se lee de su index.html (#80).
describe('fileOf', () => {
  it.each([
    ['/', 'index.html'],
    ['/en/', 'en/index.html'],
    ['/privacidad/', 'privacidad/index.html'],
    ['/en/privacy/', 'en/privacy/index.html'],
    ['/theme.js', 'theme.js'],
    ['/assets/index-Ab.js', 'assets/index-Ab.js'],
  ])('reads %s from %s', (url, file) => {
    expect(fileOf(url)).toBe(file);
  });
});

describe('offlineCacheName', () => {
  const entries: [string, string][] = [
    ['/', '<html>'],
    ['/theme.js', 'tema'],
  ];

  it('names the cache after the files and their content', () => {
    expect(offlineCacheName(entries)).toMatch(/^contour-offline-[0-9a-f]{12}$/);
    expect(offlineCacheName([...entries])).toBe(offlineCacheName(entries));
    expect(
      offlineCacheName([
        ['/', '<html>'],
        ['/assets/b.js', 'tema'],
      ]),
    ).not.toBe(offlineCacheName(entries));
  });

  // Revisión final: un deploy que solo cambia el HTML, `theme.js` o
  // `_headers` también tiene que llegar a la copia sin conexión.
  it('changes when only a content changes', () => {
    expect(
      offlineCacheName([
        ['/', '<html>'],
        ['/theme.js', 'tema nuevo'],
      ]),
    ).not.toBe(offlineCacheName(entries));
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
