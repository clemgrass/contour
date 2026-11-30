import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ALLOWED_INSTALLED,
  checkBundled,
  withRuntimeDeps,
  checkInstalled,
  isAllowed,
  type LicenseException,
} from '../scripts/check-licenses.ts';

const pkg = (name: string, version: string, license: string) => ({
  name,
  versions: [version],
  license,
});

const exception = (pkgAtVersion: string): LicenseException => ({
  package: pkgAtVersion,
  license: 'MIT',
  source: 'https://example.test/LICENSE',
  date: '2026-11-29',
});

const VITE = { name: 'vite', version: '8.3.8' };
const THIRD_PARTY = [
  '================',
  'svelte 5.59.1 — MIT',
  '================',
  'texto de la licencia',
  '================',
  'vite 8.3.8 — MIT',
  '================',
].join('\n');

describe('isAllowed', () => {
  it('accepts a single allowed license', () => {
    expect(isAllowed('MIT', ALLOWED_INSTALLED)).toBe(true);
  });

  it('accepts an OR expression when one side is allowed', () => {
    expect(isAllowed('(MIT OR GPL-3.0)', ALLOWED_INSTALLED)).toBe(true);
  });

  it('rejects an AND expression when one side is not allowed', () => {
    expect(isAllowed('MIT AND Zlib', ALLOWED_INSTALLED)).toBe(false);
  });

  it('rejects licenses outside the list', () => {
    expect(isAllowed('GPL-3.0', ALLOWED_INSTALLED)).toBe(false);
  });

  it('rejects empty, unknown and non-SPDX values', () => {
    for (const value of ['', 'Unknown', 'SEE LICENSE IN LICENSE.md']) {
      expect(isAllowed(value, ALLOWED_INSTALLED), value).toBe(false);
    }
  });
});

describe('checkInstalled', () => {
  it('passes when every license is allowed', () => {
    expect(checkInstalled({ MIT: [pkg('a', '1.0.0', 'MIT')] }, [])).toEqual([]);
  });

  it('reports a package with a license outside the list', () => {
    const errors = checkInstalled(
      { 'GPL-3.0': [pkg('pkg', '1.0.0', 'GPL-3.0')] },
      [],
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/pkg@1\.0\.0.*GPL-3\.0/);
  });

  it('accepts a reviewed exception for the exact version', () => {
    const report = { Unknown: [pkg('pkg', '1.0.0', 'Unknown')] };
    expect(checkInstalled(report, [exception('pkg@1.0.0')])).toEqual([]);
  });

  it('does not carry an exception to another version', () => {
    const report = { Unknown: [pkg('pkg', '1.0.0', 'Unknown')] };
    expect(checkInstalled(report, [exception('pkg@0.9.0')])).toHaveLength(1);
  });

  it('accepts LGPL-3.0-or-later when installed', () => {
    const report = {
      'LGPL-3.0-or-later': [
        pkg('@img/sharp-libvips-linux-x64', '1.3.4', 'LGPL-3.0-or-later'),
      ],
    };
    expect(checkInstalled(report, [])).toEqual([]);
  });
});

describe('checkBundled', () => {
  const svelte = { name: 'svelte', version: '5.59.1', identifier: 'MIT' };

  it('passes when every bundled package and vite are listed', () => {
    expect(checkBundled([svelte], VITE, THIRD_PARTY)).toEqual([]);
  });

  it('reports a version that does not match THIRD_PARTY_LICENSES', () => {
    const errors = checkBundled(
      [{ ...svelte, version: '5.60.0' }],
      VITE,
      THIRD_PARTY,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/svelte 5\.60\.0/);
  });

  it('requires vite even when license.json does not list it', () => {
    const withoutVite = THIRD_PARTY.replace('vite 8.3.8 — MIT', '');
    const errors = checkBundled([svelte], VITE, withoutVite);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/vite 8\.3\.8/);
  });

  it('reports a bundled package without a license', () => {
    const errors = checkBundled(
      [{ name: 'svelte', version: '5.59.1' }],
      VITE,
      THIRD_PARTY,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/svelte@5\.59\.1/);
  });

  it('rejects MPL-2.0 inside the bundle', () => {
    const errors = checkBundled(
      [{ ...svelte, identifier: 'MPL-2.0' }],
      VITE,
      THIRD_PARTY,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/MPL-2\.0/);
  });

  it('rejects LGPL-3.0-or-later in dist', () => {
    const errors = checkBundled(
      [{ ...svelte, identifier: 'LGPL-3.0-or-later' }],
      VITE,
      THIRD_PARTY,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/no se puede distribuir/);
  });
});

// Vite no lista lo que entra por los workers (ADR 0022): todo paquete de
// `dependencies` también se exige.
describe('withRuntimeDeps', () => {
  const svelte = { name: 'svelte', version: '5.59.1', identifier: 'MIT' };
  const ort = { name: 'onnxruntime-web', version: '1.31.1', identifier: 'MIT' };

  it('adds the runtime dependencies that license.json missed', () => {
    const bundled = withRuntimeDeps([svelte], [svelte, ort]);
    expect(bundled).toEqual([svelte, ort]);
    const errors = checkBundled(bundled, VITE, THIRD_PARTY);
    expect(errors).toEqual([
      'THIRD_PARTY_LICENSES no tiene la sección "onnxruntime-web 1.31.1 — …".',
    ]);
  });

  it('keeps the list as is without runtime dependencies', () => {
    expect(withRuntimeDeps([svelte], [])).toEqual([svelte]);
  });
});

// ADR 0022: el .wasm de ORT trae Eigen (MPL-2.0); su licencia y dónde está su
// código van en THIRD_PARTY_LICENSES.
it('lists the MPL-2.0 text and the Eigen source of the ORT wasm', () => {
  const text = readFileSync('THIRD_PARTY_LICENSES', 'utf8');
  expect(text).toContain('onnxruntime-web 1.31.1 — MIT');
  expect(text).toContain('Mozilla Public License Version 2.0');
  expect(text).toContain('1d8b82b0740839c0de7f1242a3585e3390ff5f33');
});
