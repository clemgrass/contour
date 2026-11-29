import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

// Presupuesto 1 de la ADR 0011: JS y CSS iniciales ≤ 100 KB comprimidos.
// Lighthouse mide cada tipo por separado y no puede sumarlos; esto revisa la
// suma sobre el `index.html` que genera Vite.

export const INITIAL_BUDGET_BYTES = 102400;

const ASSET_PATTERN =
  /<script\b[^>]*\bsrc="([^"]+)"|<link\b[^>]*\brel="(?:modulepreload|stylesheet)"[^>]*\bhref="([^"]+)"/g;

export function initialAssets(html: string): string[] {
  const paths = new Set<string>();
  for (const match of html.matchAll(ASSET_PATTERN)) {
    const url = match[1] ?? match[2];
    if (url === undefined || /^[a-z][a-z0-9+.-]*:/i.test(url)) continue;
    paths.add(url.replace(/^\//, ''));
  }
  return [...paths];
}

export function measureInitialSize(distDir: string): {
  files: { path: string; gzipBytes: number }[];
  total: number;
} {
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  const assets = initialAssets(html);
  if (!assets.some((path) => path.endsWith('.js'))) {
    throw new Error(
      `No encontré ningún script en ${distDir}/index.html: el chequeo no mediría nada. ¿Cambió el HTML que genera Vite?`,
    );
  }
  const files = assets.map((path) => {
    let content: Buffer;
    try {
      content = readFileSync(join(distDir, path));
    } catch {
      throw new Error(`index.html carga ${path}, pero no está en ${distDir}`);
    }
    return { path, gzipBytes: gzipSync(content).length };
  });
  const total = files.reduce((sum, file) => sum + file.gzipBytes, 0);
  return { files, total };
}

if (import.meta.main) {
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
  const { files, total } = measureInitialSize('dist');
  for (const file of files) console.log(`${kb(file.gzipBytes)}  ${file.path}`);
  console.log(
    `Total JS + CSS inicial: ${kb(total)} de ${kb(INITIAL_BUDGET_BYTES)}`,
  );
  if (total > INITIAL_BUDGET_BYTES) {
    console.error('Se pasa del presupuesto de la ADR 0011.');
    process.exit(1);
  }
}
