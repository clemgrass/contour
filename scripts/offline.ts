import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { build } from 'vite';

// El service worker sin conexión (#53, docs/specs/2026-12-03-sin-conexion.md).
// `scripts/prerender.ts` lo compila al final, cuando ya están el HTML y los
// assets: así la lista es exactamente lo que se despliega.

const SW_ENTRY = 'src/ui/offline/sw.ts';

// Lo que la página necesita para cargar y quitar un fondo. Rutas relativas
// al outDir, con `/`. Quedan fuera `/modelo/*` (sale de OPFS), `version.json`,
// `robots.txt`, `sitemap.xml`, las imágenes `og-*`, `_headers` y `sw.js`.
export function precacheList(files: string[]): string[] {
  const urls: string[] = [];
  for (const file of files) {
    if (file === 'index.html') urls.push('/');
    else if (file === 'en/index.html') urls.push('/en/');
    else if (file === 'theme.js') urls.push('/theme.js');
    else if (file.startsWith('assets/')) urls.push(`/${file}`);
  }
  return urls.sort();
}

// Cambia con cualquier archivo de la lista: cada deploy tiene su caché.
export function offlineCacheName(list: string[]): string {
  const hash = createHash('sha256').update(list.join('\n')).digest('hex');
  return `contour-offline-${hash.slice(0, 12)}`;
}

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
  const list = precacheList(filesIn(outDir));
  const cacheName = offlineCacheName(list);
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
