import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Regla de licencias de la ADR 0003. Dos revisiones:
// 1. Todas las dependencias instaladas tienen una licencia permitida.
// 2. Lo que llega a dist/ (según `build.license` de Vite) tiene una licencia
//    permisiva y su aviso está en THIRD_PARTY_LICENSES. Vite se exige siempre:
//    inyecta su polyfill de modulepreload y `__vitePreload`, que no aparecen
//    en license.json porque son módulos virtuales.

export const ALLOWED_INSTALLED = [
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'Unlicense',
  'Python-2.0',
  'PSF-2.0', // decidido por el usuario el 2026-11-29 (argparse, vía lhci)
  'CC-BY-4.0',
  'MPL-2.0',
  // Decidido por el usuario el 2026-11-29: libvips, vía wrangler → miniflare →
  // sharp. Es herramienta de deploy y nunca llega a dist/.
  'LGPL-3.0-or-later',
] as const;

// Lo que se distribuye: sin MPL (copyleft por archivo), CC-BY (atribución
// pensada para contenido, no para código) ni LGPL (obligaciones al
// distribuir).
const NOT_BUNDLED: readonly string[] = [
  'MPL-2.0',
  'CC-BY-4.0',
  'LGPL-3.0-or-later',
];
export const ALLOWED_BUNDLED = ALLOWED_INSTALLED.filter(
  (license) => !NOT_BUNDLED.includes(license),
);

export interface LicenseException {
  package: string; // nombre@versión exacta
  license: string;
  source: string; // URL donde se verificó
  date: string;
}

type InstalledReport = Record<
  string,
  { name: string; versions: string[]; license: string }[]
>;

interface BundledPackage {
  name: string;
  version: string;
  identifier?: string;
}

// Evalúa una expresión SPDX contra la lista permitida.
// `A OR B` pasa si alguna está permitida; `A AND B` exige todas.
// Vacío, `Unknown`, `SEE LICENSE IN …` y lo que no esté en la lista: false.
export function isAllowed(
  expression: string,
  allowed: readonly string[],
): boolean {
  const inner = expression.trim().replace(/^\((.*)\)$/, '$1');
  // Paréntesis anidados: raros en npm. Se rechazan en vez de adivinar.
  if (inner === '' || /[()]/.test(inner)) return false;
  // AND pesa más que OR: se parte primero por OR y cada parte por AND.
  return inner
    .split(' OR ')
    .some((option) =>
      option.split(' AND ').every((id) => allowed.includes(id.trim())),
    );
}

export function checkInstalled(
  report: InstalledReport,
  exceptions: LicenseException[],
): string[] {
  const excepted = new Set(exceptions.map((e) => e.package));
  const errors: string[] = [];
  for (const packages of Object.values(report)) {
    for (const { name, versions, license } of packages) {
      for (const version of versions) {
        const id = `${name}@${version}`;
        if (isAllowed(license, ALLOWED_INSTALLED) || excepted.has(id)) continue;
        errors.push(
          `${id}: licencia "${license}" fuera de la lista de la ADR 0003. ` +
            'Si se revisó a mano, va en scripts/licenses-exceptions.json.',
        );
      }
    }
  }
  return errors;
}

// Vite arma license.json solo con el bundle principal: lo que entra por un
// worker (como onnxruntime-web) no aparece. Todo paquete de `dependencies`
// llega a dist/, así que se suma a la lista (ADR 0022).
export function withRuntimeDeps(
  bundled: BundledPackage[],
  runtime: BundledPackage[],
): BundledPackage[] {
  const seen = new Set(bundled.map(({ name }) => name));
  return [...bundled, ...runtime.filter(({ name }) => !seen.has(name))];
}

export function checkBundled(
  bundled: BundledPackage[],
  vite: { name: string; version: string },
  thirdParty: string,
): string[] {
  const errors: string[] = [];
  const listed = (name: string, version: string) =>
    thirdParty
      .split('\n')
      .some((line) => line.startsWith(`${name} ${version} — `));

  for (const { name, version, identifier } of bundled) {
    if (!identifier || !isAllowed(identifier, ALLOWED_BUNDLED)) {
      errors.push(
        `${name}@${version} está en dist/ con licencia "${identifier ?? 'sin declarar'}", que no se puede distribuir (ADR 0003).`,
      );
    }
  }
  for (const { name, version } of [...bundled, vite]) {
    if (!listed(name, version)) {
      errors.push(
        `THIRD_PARTY_LICENSES no tiene la sección "${name} ${version} — …".`,
      );
    }
  }
  return errors;
}

if (import.meta.main) {
  const read = (path: string) => readFileSync(path, 'utf8');
  let bundled: BundledPackage[];
  try {
    bundled = JSON.parse(read('dist/.vite/license.json')) as BundledPackage[];
  } catch {
    console.error('Falta dist/.vite/license.json: corre `vite build` antes.');
    process.exit(1);
  }
  const report = JSON.parse(
    execFileSync('pnpm', ['licenses', 'list', '--json'], { encoding: 'utf8' }),
  ) as InstalledReport;
  const exceptions = JSON.parse(
    read('scripts/licenses-exceptions.json'),
  ) as LicenseException[];
  const vite = JSON.parse(read('node_modules/vite/package.json')) as {
    name: string;
    version: string;
  };
  const dependencies = Object.keys(
    (JSON.parse(read('package.json')) as { dependencies?: object })
      .dependencies ?? {},
  );
  const runtime = dependencies.map((name) => {
    const installed = JSON.parse(read(`node_modules/${name}/package.json`)) as {
      version: string;
      license?: string;
    };
    return {
      name,
      version: installed.version,
      identifier: installed.license,
    };
  });
  const errors = [
    ...checkInstalled(report, exceptions),
    ...checkBundled(
      withRuntimeDeps(bundled, runtime),
      vite,
      read('THIRD_PARTY_LICENSES'),
    ),
  ];
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
  console.log('Licencias en regla (ADR 0003).');
}
