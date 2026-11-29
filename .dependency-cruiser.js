/** @type {import('dependency-cruiser').IConfiguration} */
export default {
  forbidden: [
    // Zonas de la ADR 0005. Las prueba test/zones.test.ts.
    {
      name: 'not-to-ui',
      comment: 'Nadie importa ui (ADR 0005).',
      severity: 'error',
      from: { pathNot: '^src/ui/' },
      to: { path: '^src/ui/' },
    },
    {
      name: 'ui-only-public-api',
      comment:
        'ui usa image y segmentation solo por su API pública, el index.ts de cada zona (ADR 0005).',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: {
        path: '^src/(image|segmentation)/',
        pathNot: '^src/(image|segmentation)/index\\.ts$',
      },
    },
    {
      name: 'ui-not-to-model',
      comment:
        'ui no usa model directo: el modelo se pide a través de segmentation (ADR 0005).',
      severity: 'error',
      from: { path: '^src/ui/' },
      to: { path: '^src/model/' },
    },
    {
      name: 'engine-only-in-engine',
      comment:
        'La librería del motor se importa solo en segmentation/engine/, detrás de Segmenter (ADR 0005, 0015).',
      severity: 'error',
      from: { pathNot: '^src/segmentation/engine/' },
      to: { path: '(^|/)onnxruntime-web(/|$)' },
    },

    // Reglas estándar, como las genera `depcruise --init`.
    {
      name: 'no-circular',
      comment: 'Los ciclos hacen el código difícil de entender y de probar.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'El import apunta a algo que no existe.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'not-to-dev-dep',
      comment:
        'El código de la app no usa devDependencies: no estarían en el bundle.',
      severity: 'error',
      from: { path: '^src/', pathNot: '\\.test\\.ts$' },
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['type-only'],
        pathNot: ['node_modules/@types/'],
      },
    },
    {
      name: 'no-non-package-json',
      comment: 'El paquete importado no está en package.json.',
      severity: 'error',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.app.json' },
    tsPreCompilationDeps: true,
    // Svelte compila a imports como svelte/internal/client, que solo existen
    // en el campo exports de su package.json. El código corre en el navegador.
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'browser', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
