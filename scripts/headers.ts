import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

// Lee el archivo `_headers` de Cloudflare (ADR 0010) para aplicar las mismas
// cabeceras en `vite preview`. Solo soporta lo que usa el proyecto: rutas
// exactas y rutas que terminan en `*`.

export interface HeaderRule {
  pattern: string;
  headers: [name: string, value: string][];
}

export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = [];
  text.split('\n').forEach((raw, index) => {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) return;

    if (!/^\s/.test(line)) {
      rules.push({ pattern: trimmed, headers: [] });
      return;
    }

    const where = `_headers, línea ${index + 1}`;
    const current = rules.at(-1);
    if (!current) {
      throw new Error(`${where}: hay una cabecera antes de cualquier ruta`);
    }
    const colon = trimmed.indexOf(':');
    if (colon <= 0) {
      throw new Error(`${where}: se esperaba "Nombre: valor"`);
    }
    current.headers.push([
      trimmed.slice(0, colon).trim(),
      trimmed.slice(colon + 1).trim(),
    ]);
  });
  return rules;
}

function matches(pattern: string, path: string): boolean {
  return pattern.endsWith('*')
    ? path.startsWith(pattern.slice(0, -1))
    : path === pattern;
}

// Aplica en orden todas las reglas que calzan. Si una cabecera se repite,
// junta los valores con ", ", como Cloudflare.
export function headersFor(
  rules: HeaderRule[],
  path: string,
): Map<string, string> {
  const result = new Map<string, string>();
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    for (const [name, value] of rule.headers) {
      const previous = result.get(name);
      result.set(
        name,
        previous === undefined ? value : `${previous}, ${value}`,
      );
    }
  }
  return result;
}

// Solo en `vite preview`: el servidor de desarrollo inyecta estilos y scripts
// en línea, y con la CSP no funcionaría. Sin `_headers` no arranca, para que
// Playwright nunca pruebe una página sin CSP.
export function previewHeaders(): Plugin {
  let outDir = 'dist';
  return {
    name: 'contour:preview-headers',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    configurePreviewServer(server) {
      const file = join(outDir, '_headers');
      let text: string;
      try {
        text = readFileSync(file, 'utf8');
      } catch {
        throw new Error(
          `Falta ${file}: vite preview no sirve la página sin sus cabeceras (ADR 0010)`,
        );
      }
      const rules = parseHeaders(text);
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        for (const [name, value] of headersFor(rules, path)) {
          res.setHeader(name, value);
        }
        next();
      });
    },
  };
}
