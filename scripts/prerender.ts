import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';
import { buildServiceWorker } from './offline.ts';

// Build de la página (ADR 0020): compila el cliente, compila la entrada de
// servidor y escribe un HTML por idioma (ADR 0019) y página (#80), más robots.txt y
// sitemap.xml (docs/specs/2026-11-29-seo.md).
// Uso: node scripts/prerender.ts [--mode e2e]

// El puerto de `vite preview` en Playwright: así el canonical local apunta a
// la página que se está probando.
export const LOCAL_SITE_URL = 'http://localhost:4173';

// Origen de los previews sin SITE_URL. `.invalid` está reservado (RFC 2606):
// nunca resuelve y se nota que no es real. Los previews traen
// `X-Robots-Tag: noindex`, así que Google no ve este canonical.
export const PREVIEW_SITE_URL = 'https://contour.invalid';

// La rama que despliega a producción (ADR 0001).
const PRODUCTION_BRANCH = 'main';

// Producción va a dist/. El build de pruebas (`--mode e2e`, con
// FakeSegmenter) va aparte, dentro de node_modules/: git, Prettier y eslint ya
// lo ignoran. Lo sirve `vite preview --outDir` para Playwright.
export function outDirFor(mode: string | undefined): string {
  if (mode === undefined || mode === 'production') return 'dist';
  if (mode === 'e2e') return 'node_modules/.contour-e2e';
  throw new Error(`Modo desconocido: "${mode}". Se espera production o e2e.`);
}
// Dentro de node_modules: git, prettier y eslint ya lo ignoran.
const SSR_DIR = 'node_modules/.contour-ssr';
const SSR_ENTRY = 'src/ui/entry-server.ts';

const LANG_ATTRIBUTE = '<html lang="es">';
const HEAD_MARKER = '<!--app-head-->';
const BODY_MARKER = '<!--app-body-->';

// Lo que exporta src/ui/entry-server.ts. Se revisa en tiempo de ejecución,
// porque este programa de TypeScript no ve los archivos .svelte.
interface ServerModule {
  LANGS: readonly string[];
  PAGES: readonly string[];
  pagePath: (lang: string, page: string) => string;
  manifestPath: (lang: string) => string;
  webManifest: (lang: string) => string;
  renderPage: (
    lang: string,
    origin: string,
    page: string,
  ) => { head: string; body: string };
}

// La plantilla de cada página, como la deja Vite en outDir (vite.config.ts).
// `privacy.html` se borra después de leerla: nadie tiene que verla sin
// llenar. `index.html` se sobrescribe con el inicio en español.
const TEMPLATES: Record<string, string> = {
  home: 'index.html',
  privacy: 'privacy.html',
};

// El origen de las URLs absolutas: canonical, hreflang, og:url y sitemap.
export function resolveSiteUrl(
  env: Record<string, string | undefined>,
): string {
  const raw = env.SITE_URL?.trim() ?? '';
  if (raw === '') {
    if (env.WORKERS_CI === undefined || env.WORKERS_CI === '') {
      return LOCAL_SITE_URL;
    }
    // Cloudflare no pasa las variables de build a las ramas que no son de
    // producción (cloudflare/developer-platform#94, abierto): un preview usa
    // PREVIEW_SITE_URL. Producción, o una rama desconocida, nunca publica un
    // canonical inventado.
    const branch = env.WORKERS_CI_BRANCH ?? '';
    if (branch === '' || branch === PRODUCTION_BRANCH) {
      throw new Error(
        'Falta SITE_URL en las variables de Workers Builds. Ver "Origen del sitio" en el README.',
      );
    }
    return PREVIEW_SITE_URL;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`SITE_URL no es una URL: "${raw}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`SITE_URL tiene que ser http o https: "${raw}"`);
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    throw new Error(
      `SITE_URL tiene que ser solo el origen, sin ruta, query ni hash: "${raw}"`,
    );
  }
  return url.origin;
}

function replaceOnce(
  html: string,
  marker: string,
  replacement: string,
): string {
  const count = html.split(marker).length - 1;
  if (count !== 1) {
    throw new Error(
      `index.html tiene que tener "${marker}" una vez y lo tiene ${count}`,
    );
  }
  // Con una función, `$&` y compañía del reemplazo se copian tal cual.
  return html.replace(marker, () => replacement);
}

export function fillTemplate(
  template: string,
  lang: string,
  page: { head: string; body: string },
): string {
  let html = replaceOnce(template, LANG_ATTRIBUTE, `<html lang="${lang}">`);
  html = replaceOnce(html, HEAD_MARKER, page.head);
  return replaceOnce(html, BODY_MARKER, page.body);
}

export function robotsTxt(origin: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
}

function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

// Sin lastmod: la fecha del build no dice cuándo cambió el contenido.
export function sitemapXml(urls: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => `  <url><loc>${escapeXml(url)}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

// Con el stack: en el log de Workers Builds es lo único que dice en qué
// archivo falló el render.
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.stack ?? error.message;
}

function parseMode(argv: string[]): string | undefined {
  if (argv.length === 0) return undefined;
  const [flag, mode] = argv;
  if (flag !== '--mode' || mode === undefined || argv.length !== 2) {
    throw new Error('Uso: node scripts/prerender.ts [--mode <modo>]');
  }
  return mode;
}

async function loadServerModule(): Promise<ServerModule> {
  const file = resolve(SSR_DIR, 'entry-server.js');
  const loaded = (await import(
    pathToFileURL(file).href
  )) as Partial<ServerModule>;
  if (
    !Array.isArray(loaded.LANGS) ||
    !Array.isArray(loaded.PAGES) ||
    typeof loaded.pagePath !== 'function' ||
    typeof loaded.manifestPath !== 'function' ||
    typeof loaded.webManifest !== 'function' ||
    typeof loaded.renderPage !== 'function'
  ) {
    throw new Error(
      `${file} no exporta LANGS, PAGES, pagePath, manifestPath, webManifest y renderPage: ¿cambió ${SSR_ENTRY}?`,
    );
  }
  return loaded as ServerModule;
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  console.log(`✓ ${path}`);
}

if (import.meta.main) {
  try {
    const mode = parseMode(process.argv.slice(2));
    // Antes de compilar: si falta el origen, falla en segundos.
    const origin = resolveSiteUrl(process.env);
    if (origin === PREVIEW_SITE_URL) {
      console.warn(
        `Aviso: sin SITE_URL en esta rama. El canonical usa ${PREVIEW_SITE_URL} (preview con noindex).`,
      );
    }
    const outDir = outDirFor(mode);
    await build({ mode, build: { outDir } });
    await build({
      mode,
      build: {
        ssr: SSR_ENTRY,
        outDir: SSR_DIR,
        emptyOutDir: true,
        copyPublicDir: false,
      },
    });
    const server = await loadServerModule();
    const templates = new Map(
      server.PAGES.map((page) => {
        const file = TEMPLATES[page];
        if (file === undefined) {
          throw new Error(`Falta la plantilla de la página "${page}"`);
        }
        return [page, readFileSync(join(outDir, file), 'utf8')] as const;
      }),
    );
    // La plantilla de privacidad se borra antes de escribir: `index.html` se
    // sobrescribe con el inicio en español.
    rmSync(join(outDir, 'privacy.html'));
    const urls: string[] = [];
    for (const page of server.PAGES) {
      for (const lang of server.LANGS) {
        const html = fillTemplate(
          templates.get(page) ?? '',
          lang,
          server.renderPage(lang, origin, page),
        );
        write(join(outDir, server.pagePath(lang, page), 'index.html'), html);
        urls.push(origin + server.pagePath(lang, page));
      }
    }
    for (const lang of server.LANGS) {
      // El manifest de la app instalada, en el idioma de la página (#72).
      write(join(outDir, server.manifestPath(lang)), server.webManifest(lang));
    }
    write(join(outDir, 'robots.txt'), robotsTxt(origin));
    write(join(outDir, 'sitemap.xml'), sitemapXml(urls));
    // Las licencias de terceros, enlazadas desde la página de privacidad
    // (#75, #80). Se copia en el build para no versionar dos veces el mismo
    // archivo: THIRD_PARTY_LICENSES es el que revisa check-licenses.
    copyFileSync('THIRD_PARTY_LICENSES', join(outDir, 'licencias.txt'));
    // Al final: la lista del service worker es lo que quedó en outDir (#53).
    await buildServiceWorker(outDir);
    console.log(`Prerender listo con el origen ${origin}`);
  } catch (error) {
    console.error(describeError(error));
    process.exitCode = 1;
  }
}
