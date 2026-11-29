import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

// Lee el archivo `_headers` de Cloudflare (ADR 0010) para aplicar las mismas
// cabeceras en `vite preview` y revisarlas en Playwright y en el smoke. Solo
// soporta lo que usa el proyecto: rutas exactas, rutas que terminan en `*` y
// `! Nombre` para quitar una cabecera.

// `null` es `! Nombre`: la cabecera no debe venir.
export type HeaderOp = [name: string, value: string | null];

export interface HeaderRule {
  pattern: string;
  headers: HeaderOp[];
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
    if (trimmed.startsWith('!')) {
      const name = trimmed.slice(1).trim();
      if (name === '') {
        throw new Error(
          `${where}: falta el nombre de la cabecera después de "!"`,
        );
      }
      // Cloudflare ignora la línea si falta el espacio: aquí es un error, para
      // que no pase en local lo que en producción no se aplica.
      if (!trimmed.startsWith('! ')) {
        throw new Error(`${where}: se esperaba "! Nombre", con espacio`);
      }
      current.headers.push([name, null]);
      return;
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
// junta los valores con ", ", como Cloudflare. Dentro de cada regla, como
// Cloudflare, primero van todos los `! Nombre` (borran lo de reglas
// anteriores) y después los valores, sin importar el orden de las líneas.
// Los nombres no distinguen mayúsculas: la clave es el nombre como se
// escribió en la última línea que la tocó. `null`: no debe venir.
export function headersFor(
  rules: HeaderRule[],
  path: string,
): Map<string, string | null> {
  const byLowerName = new Map<string, HeaderOp>();
  for (const rule of rules) {
    if (!matches(rule.pattern, path)) continue;
    const ops = [
      ...rule.headers.filter(([, value]) => value === null),
      ...rule.headers.filter(([, value]) => value !== null),
    ];
    for (const [name, value] of ops) {
      const key = name.toLowerCase();
      const previous = byLowerName.get(key)?.[1];
      byLowerName.set(key, [
        name,
        value === null || previous == null ? value : `${previous}, ${value}`,
      ]);
    }
  }
  return new Map(byLowerName.values());
}

// Pone las cabeceras de `_headers` en cada respuesta, como Cloudflare.
export function headersMiddleware(
  rules: HeaderRule[],
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  return (req, res, next) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    const absent: string[] = [];
    for (const [name, value] of headersFor(rules, path)) {
      if (value === null) absent.push(name.toLowerCase());
      else res.setHeader(name, value);
    }
    if (absent.length > 0) {
      // sirv pone sus cabeceras después de este middleware. writeHead es el
      // último momento antes de enviarlas (Node lo llama también en un
      // `end()` sin writeHead): ahí se quitan las marcadas con `!`.
      const writeHead = res.writeHead.bind(res) as (
        ...args: unknown[]
      ) => ServerResponse;
      res.writeHead = (...args: unknown[]) => {
        for (const name of absent) res.removeHeader(name);
        const last = args.at(-1);
        if (typeof last === 'object' && last !== null && !Array.isArray(last)) {
          args[args.length - 1] = Object.fromEntries(
            Object.entries(last).filter(
              ([name]) => !absent.includes(name.toLowerCase()),
            ),
          );
        }
        return writeHead(...args);
      };
    }
    next();
  };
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
      server.middlewares.use(headersMiddleware(parseHeaders(text)));
    },
  };
}
