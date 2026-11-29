import { beforeAll, describe, expect, it } from 'vitest';
import { cruise } from 'dependency-cruiser';
import extractDepcruiseOptions from 'dependency-cruiser/config-utl/extract-depcruise-options';

// Prueba las reglas de zonas de la ADR 0005 con la config real, contra
// fixtures que imitan src/. Los imports prohibidos de los fixtures son a
// propósito. onnxruntime-web no está instalado, así que también salta
// not-to-unresolvable: por eso se filtran solo las reglas de zonas.
const FIXTURES = 'test/fixtures/zones';
const ZONE_RULES = [
  'not-to-ui',
  'ui-only-public-api',
  'ui-not-to-model',
  'engine-only-in-engine',
];

let violations: { from: string; rule: string }[] = [];

function rulesFrom(file: string): string[] {
  return violations.filter((v) => v.from === file).map((v) => v.rule);
}

beforeAll(async () => {
  const options = await extractDepcruiseOptions('./.dependency-cruiser.js');
  const { output } = await cruise(['src'], { ...options, baseDir: FIXTURES });
  if (typeof output === 'string') {
    throw new Error('dependency-cruiser devolvió texto y no un resultado');
  }
  violations = output.summary.violations
    .filter((v) => ZONE_RULES.includes(v.rule.name))
    .map((v) => ({ from: v.from, rule: v.rule.name }));
});

describe('zone rules', () => {
  it('allows public api and engine imports', () => {
    for (const file of [
      'src/ui/App.ts',
      'src/image/index.ts',
      'src/segmentation/index.ts',
      'src/segmentation/engine/runner.ts',
      'src/segmentation/engine/session/create.ts',
    ]) {
      expect(rulesFrom(file), file).toEqual([]);
    }
  });

  it.each([
    ['src/image/uses-ui.ts', 'not-to-ui'],
    ['src/ui/deep-image.ts', 'ui-only-public-api'],
    ['src/ui/uses-model.ts', 'ui-not-to-model'],
    ['src/image/uses-engine.ts', 'engine-only-in-engine'],
    ['src/segmentation/uses-engine.ts', 'engine-only-in-engine'],
  ])('flags each forbidden import with its rule: %s', (file, rule) => {
    expect(rulesFrom(file)).toEqual([rule]);
  });

  it('reads imports inside svelte components', () => {
    expect(rulesFrom('src/ui/DeepImage.svelte')).toEqual([
      'ui-only-public-api',
    ]);
  });

  it('reports nothing else', () => {
    expect(violations).toHaveLength(6);
  });
});
