import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'vite';

// El service worker sin conexión (#53, docs/specs/2026-12-03-sin-conexion.md).
// `scripts/prerender.ts` lo compila al final, cuando ya están el HTML y los
// assets: así la lista es exactamente lo que se despliega.

const SW_ENTRY = 'src/ui/offline/sw.ts';

// Lo que la página necesita para cargar y quitar un fondo, y la privacidad
// con sus licencias (#75, #80). Rutas relativas al outDir, con
// `/`. Quedan fuera `/modelo/*` (sale de OPFS), `version.json`,
// `robots.txt`, `sitemap.xml`, las imágenes `og-*`, `_headers` y `sw.js`.
export function precacheList(files: string[]): string[] {
  const urls: string[] = [];
  for (const file of files) {
    if (file === 'index.html') urls.push('/');
    else if (file === 'en/index.html') urls.push('/en/');
    else if (file === 'theme.js') urls.push('/theme.js');
    else if (file === 'licencias.txt') urls.push('/licencias.txt');
    else if (file === 'privacidad/index.html') urls.push('/privacidad/');
    else if (file === 'en/privacy/index.html') urls.push('/en/privacy/');
    else if (file.startsWith('assets/')) urls.push(`/${file}`);
  }
  return urls.sort();
}

// Cambia con el nombre o el contenido de cualquier archivo guardado (y con
// `_headers`, que va en las respuestas guardadas). Así cambia `sw.js`, y un
// deploy que solo toca el HTML o `theme.js` también llega a la copia sin
// conexión.
export function offlineCacheName(
  entries: [name: string, content: string | Uint8Array][],
): string {
  const hash = createHash('sha256');
  for (const [name, content] of entries) {
    const digest = createHash('sha256').update(content).digest('hex');
    hash.update(`${name}\n${digest}\n`);
  }
  return `contour-offline-${hash.digest('hex').slice(0, 12)}`;
}

// El archivo de outDir que responde a una URL de la lista: una página
// (termina en `/`) se sirve desde su index.html.
export const fileOf = (url: string) =>
  url.endsWith('/') ? `${url.slice(1)}index.html` : url.slice(1);

function filesIn(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      relative(dir, `${entry.parentPath}${sep}${entry.name}`)
        .split(sep)
        .join('/'),
    );
}

export async function buildServiceWorker(outDir: string): Promise<void> {
  const files = filesIn(outDir);
  const list = precacheList(files);
  const entries: [string, Uint8Array][] = list.map((url) => [
    url,
    readFileSync(join(outDir, fileOf(url))),
  ]);
  if (files.includes('_headers')) {
    entries.push(['_headers', readFileSync(join(outDir, '_headers'))]);
  }
  const cacheName = offlineCacheName(entries);
  await build({
    configFile: false,
    logLevel: 'warn',
    publicDir: false,
    define: {
      __PRECACHE__: JSON.stringify(list),
      __CACHE_NAME__: JSON.stringify(cacheName),
    },
    build: {
      outDir,
      emptyOutDir: false,
      copyPublicDir: false,
      lib: {
        entry: SW_ENTRY,
        formats: ['iife'],
        name: 'contourServiceWorker',
        fileName: () => 'sw.js',
      },
    },
  });
  console.log(`✓ ${outDir}/sw.js (${list.length} archivos, ${cacheName})`);
}
