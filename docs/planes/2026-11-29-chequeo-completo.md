# Chequeo completo: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** `pnpm verify` corre en menos de 5 min Vitest en Chromium, Playwright con CSP y axe, Lighthouse CI, `pnpm audit` y licencias. El hook `pre-push` lo exige.

**Arquitectura:** las cabeceras viven en `public/_headers`, y un plugin de `vite preview` las aplica. La lógica de los chequeos propios (cabeceras, tamaño, licencias) son funciones puras en `scripts/`, probadas en Node. Los scripts que corre `verify` solo leen archivos y las llaman. Vitest, Playwright y Lighthouse usan el mismo Chromium de Playwright.

**Stack:** @vitest/browser-playwright 5.1.1, playwright 1.65.1, @playwright/test 1.65.1, @axe-core/playwright 4.14.0, @lhci/cli 0.16.1.

**Spec:** `docs/specs/2026-11-29-chequeo-completo.md`

## Restricciones globales
- Versiones exactas de la tabla del spec, sin `^` ni `~`.
- Claude no instala. Da el comando con `!` y lo corre el usuario.
- Claude no crea ni edita `.githooks/`. Lo crea el usuario con el contenido del spec.
- Se muestran al usuario antes de crearlos o editarlos: `public/_headers`, `lighthouserc.cjs` y `eslint.config.js`.
- `retries: 0` en Playwright. Nada de `skip`, reintentos ni esperas fijas.
- Lighthouse CI: solo `lhci collect` y `lhci assert`. Nunca `autorun` ni `upload`.
- Lo que corre `verify` con navegador va dentro de `systemd-run --user` con `MemoryMax=3G` mientras se construye (memoria `procesos-pesados-con-limite`).
- Identificadores en inglés, comentarios en español, textos de error en español.
- Los scripts de `scripts/` son TypeScript que Node 26 corre sin compilar. Los imports relativos llevan la extensión `.ts`.
- Rama `chore/chequeo-completo`. Conventional Commits con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Playwright prueba algo que no es el build actual:** un `vite dev` o un `preview` viejo ya ocupa el puerto 4173. `reuseExistingServer: false` y `--strictPort`, así falla en vez de reusar. El test de cabeceras (tarea 4) falla si la página llega sin la CSP de `_headers`, que es lo que pasaría con `vite dev`.
2. **Un proyecto de Vitest sin tests pasa en verde:** Vitest falla si no encuentra tests, siempre que no se active `passWithNoTests`. La tarea 3 lo comprueba una vez, renombrando el test.
3. **Lighthouse mide corridas viejas:** `lhci collect` sin `--additive` borra `.lighthouseci/` antes de medir. La tarea 5 lo comprueba: después de dos corridas hay exactamente 3 reportes.
4. **Licencias que no son SPDX simple:** un campo `license` vacío, `Unknown` o `SEE LICENSE IN`. `isAllowed` los rechaza. Lo cubren los tests de la tarea 6.
5. **Un clon nuevo sin hook:** si `prepare` no corre, el hook no existe y el push pasa sin chequeo. La tarea 7 comprueba `git config core.hooksPath` después de `pnpm install` y que el archivo sea ejecutable.

---

### Tarea 1: rama, dependencias y Chromium

**Archivos:** modificar `package.json`, `.gitignore`, `eslint.config.js` y `tsconfig.node.json`.

- [ ] Crear la rama `chore/chequeo-completo` desde `main`. Commit del spec y el plan: `docs: agregar spec y plan del chequeo completo`.
- [ ] Mostrar una tabla con licencia, último release, mantenedores y que existe, para cada paquete (`npm view <pkg>@<versión> license maintainers time.modified`).
- [ ] Darle al usuario los comandos:
  `! pnpm add -E -D @vitest/browser-playwright@5.1.1 playwright@1.65.1 @playwright/test@1.65.1 @axe-core/playwright@4.14.0 @lhci/cli@0.16.1`
  `! pnpm exec playwright install chromium`
- [ ] Comprobar que `package.json` tiene versiones sin prefijo y que `strictDepBuilds` no frenó la instalación. Si la frenó, parar: decide el usuario.
- [ ] `.gitignore`: agregar `.lighthouseci/`, `test-results/` y `playwright-report/`.
- [ ] Mostrar y aplicar en `eslint.config.js`: agregar esas tres carpetas a `ignores`, y cambiar `files: ['**/*.js']` por `['**/*.js', '**/*.cjs']` en el bloque de archivos de config.
- [ ] `tsconfig.node.json`: `include` suma `scripts/**/*.ts` y `playwright.config.ts`. `compilerOptions` suma `allowImportingTsExtensions: true` y `erasableSyntaxOnly: true` (lo que Node puede correr sin compilar). Actualizar el comentario de cabecera.
- [ ] Correr `pnpm check`. Se espera verde.
- [ ] Commit: `chore: agregar dependencias del chequeo completo`.

### Tarea 2: `_headers` y `vite preview`

**Archivos:**
- Crear: `public/_headers`, `scripts/headers.ts` y `test/headers.test.ts`.
- Modificar: `vite.config.ts`.

**Interfaces:**
- Produce, en `scripts/headers.ts`:
  - `interface HeaderRule { pattern: string; headers: [name: string, value: string][] }`
  - `parseHeaders(text: string): HeaderRule[]`
  - `headersFor(rules: HeaderRule[], path: string): Map<string, string>`: aplica en orden todas las reglas que calzan. Si un nombre se repite, junta los valores con `, `, como Cloudflare (*no verificado en su documentación; da igual con una sola regla `/*`*).
  - `previewHeaders(): Plugin`: el plugin de Vite.

**Formato:** una línea sin sangría es una ruta. Una línea con sangría es `Nombre: valor` de la ruta anterior. `#` al inicio es un comentario. Una ruta termina en `*` (calza con el prefijo) o es exacta.

- [ ] Escribir `test/headers.test.ts`:
  - `parses the real _headers file`: lee `public/_headers`, y `headersFor(rules, '/')` trae las cuatro cabeceras del spec. La CSP es igual al texto del spec, carácter por carácter.
  - `applies splat rules to nested paths`: `/assets/index-abc.js` recibe las mismas cabeceras que `/`.
  - `ignores comments and blank lines`.
  - `combines an exact path with the splat rule`: con `/*` → `X-A: 1` y `/exact` → `X-B: 2`, `/exact` recibe las dos y `/other` solo `X-A`.
  - `rejects a header before any path`: lanza un error que dice qué línea.
  - `rejects a malformed header line`: `  sin-dos-puntos` lanza un error que dice qué línea.
- [ ] Correr `pnpm exec vitest run test/headers.test.ts`. Se espera FAIL porque el módulo no existe.
- [ ] Mostrar `public/_headers` al usuario y crearlo con el bloque exacto del spec, más un comentario `#` que cite la ADR 0010.
- [ ] Implementar `parseHeaders` y `headersFor`.
- [ ] Correr el test. Se espera PASS en los 6.
- [ ] Implementar `previewHeaders()`. En `configResolved` guarda `outDir`. En `configurePreviewServer` lee `<outDir>/_headers` con `readFileSync`. Si falta, lanza `Falta dist/_headers: vite preview no sirve la página sin sus cabeceras (ADR 0010)`. Agrega un middleware que pone las cabeceras de `headersFor(rules, pathname)` en cada respuesta. Solo `preview`, no `dev`.
- [ ] Agregarlo a `plugins` en `vite.config.ts`.
- [ ] Comprobación a mano: `pnpm build && pnpm preview` y en otra llamada `curl -sI http://localhost:4173/`. Se espera ver las cuatro cabeceras. Después, borrar `dist/_headers` y correr `pnpm preview`: tiene que fallar con el mensaje de arriba. Mostrar las dos salidas.
- [ ] `pnpm check` en verde. Commit: `feat: agregar _headers y aplicarlo en vite preview`.

### Tarea 3: Vitest Browser Mode

**Archivos:**
- Crear: `src/ui/App.browser.test.ts`.
- Modificar: `vite.config.ts` y `package.json`.

**Interfaces:**
- Produce: los proyectos `node` y `browser` de Vitest. Convención: `*.browser.test.ts` corre en Chromium.

- [ ] En `vite.config.ts`, cambiar `test` por `test.projects`, los dos con `extends: true`:
  - `node`: `include` actual, `exclude: ['**/*.browser.test.ts', '**/node_modules/**']`, `environment: 'node'`.
  - `browser`: `include: ['src/**/*.browser.test.ts']`, `browser: { enabled: true, provider: playwright(), headless: true, instances: [{ browser: 'chromium' }] }`. `playwright` viene de `@vitest/browser-playwright`.
  - Comentarios que nombren los niveles 1 y 2 de la ADR 0009.
- [ ] Escribir `src/ui/App.browser.test.ts`, test `renders the app title`: `mount(App, { target: document.body })`, `await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Contour')` y `unmount` al final. `page` viene de `vitest/browser`.
- [ ] Correr `pnpm exec vitest run --project browser`. Se espera PASS. Antes, verlo fallar una vez esperando `'Contorno'`. Mostrar las dos salidas y revertir.
- [ ] Foco 2: renombrar el test a `App.browser.tst.ts`, correr el proyecto y ver que Vitest falla con "No test files found". Revertir.
- [ ] Script `check`: cambiar `vitest run` por `vitest run --project node`. `time pnpm check` sigue bajo 30 s y no abre Chromium.
- [ ] Commit: `test: agregar Vitest Browser Mode con Chromium`.

### Tarea 4: Playwright con CSP y axe

**Archivos:**
- Crear: `playwright.config.ts`, `test/e2e/csp.ts`, `test/e2e/fixtures.ts`, `test/e2e/home.spec.ts` y `test/e2e/csp-detector.spec.ts`. Los `.spec.ts` no calzan con el `include` de Vitest (`*.test.ts`), así que Vitest no los toma.

**Interfaces:**
- Produce, en `test/e2e/csp.ts`:
  - `interface CspViolation { directive: string; blockedURI: string; sourceFile: string }`
  - `installCspRecorder(page: Page): Promise<void>`: `addInitScript` que guarda cada evento `securitypolicyviolation` en `window.__cspViolations`. También escucha `console` y guarda los errores que mencionen `Content Security Policy` o `Trusted Type` (con `directive: 'console'`).
  - `readCspViolations(page: Page): Promise<CspViolation[]>`
- Produce, en `test/e2e/fixtures.ts`: `test` y `expect`. `test` extiende el de `@playwright/test` con un fixture automático `cspViolations`: instala el recorder antes del test y, al terminar, falla si hay alguna violación. El mensaje lista directiva, URL bloqueada y archivo.

- [ ] `playwright.config.ts`:
  - `testDir: 'test/e2e'`, `retries: 0`, `forbidOnly: true`, `fullyParallel: true`, `workers: 2`, `reporter: 'list'`.
  - `use.baseURL: 'http://localhost:4173'`.
  - `webServer: { command: 'pnpm exec vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false }`.
  - `projects`: `desktop` con `devices['Desktop Chrome']` y `mobile` con `devices['Pixel 7']`.
  - Un comentario con el porqué de `retries: 0` (ADR 0009) y `workers: 2` (memoria).
- [ ] Escribir `test/e2e/csp-detector.spec.ts`, con el `test` de `@playwright/test` (no el fixture) y el recorder a mano:
  - `detects a blocked image`: navega a `/`, inserta un `<img src="https://example.invalid/x.png">` con `page.evaluate`, espera con `expect.poll` a que `readCspViolations` traiga una violación con `directive` `img-src` y `blockedURI` que empiece con `https://example.invalid`. El dominio `.invalid` asegura que nada sale aunque la CSP fallara.
  - `starts empty on a clean page`: navega a `/` y `readCspViolations` devuelve `[]`.
- [ ] Correr `pnpm build && pnpm exec playwright test csp-detector`. Se espera FAIL porque `csp.ts` no existe.
- [ ] Implementar `test/e2e/csp.ts` y `test/e2e/fixtures.ts`.
- [ ] Correr el test. Se espera PASS en los dos proyectos.
- [ ] Escribir `test/e2e/home.spec.ts` con el `test` de `fixtures.ts`:
  - `shows the app title`: `getByRole('heading', { level: 1 })` tiene el texto `Contour`.
  - `serves the headers from _headers`: el `Content-Security-Policy`, `Referrer-Policy`, `Permissions-Policy` y `X-Content-Type-Options` de la respuesta de `/` son iguales a `headersFor(parseHeaders(<public/_headers>), '/')`.
  - `has no accessibility violations`: primero `readCspViolations` es `[]`. Después, `new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()` y `violations` es `[]`.
- [ ] Correr `pnpm exec playwright test`. Se espera PASS en 5 tests × 2 proyectos.
- [ ] **Solo si** el test de axe falla por una violación de CSP cuyo `sourceFile` no es del sitio: agregar al fixture una opción `allowForeignCspSources` (falsa por defecto) que, activada, ignora las violaciones con `sourceFile` de otro origen o vacío. Activarla con `test.use` solo en el test de axe, con un comentario. Nunca `bypassCSP`. Si no hace falta, no se agrega.
- [ ] Pruebas negativas, revertidas, con su salida en la sesión:
  - Un `<script>console.log(1)</script>` en línea en `index.html`: `shows the app title` falla por `script-src`.
  - Un `<p class="low">texto</p>` en `App.svelte` con `.low { color: #ccc; }` sobre blanco: el test de axe falla por `color-contrast`.
- [ ] `pnpm check` en verde. Commit: `test: agregar Playwright con CSP y axe sobre el build`.

### Tarea 5: Lighthouse CI y tamaño inicial

**Archivos:**
- Crear: `lighthouserc.cjs`, `scripts/check-size.ts` y `test/check-size.test.ts`.

**Interfaces:**
- Produce, en `scripts/check-size.ts`:
  - `INITIAL_BUDGET_BYTES = 102400`
  - `initialAssets(html: string): string[]`: rutas de `<script src>`, `<link rel="modulepreload" href>` y `<link rel="stylesheet" href>`, sin `/` inicial y sin repetidas. Ignora las URL absolutas con esquema.
  - `measureInitialSize(distDir: string): { files: { path: string; gzipBytes: number }[]; total: number }`: lanza un error si un archivo listado no existe.
  - Si se corre como script (`import.meta.main`), mide `dist/`, imprime cada archivo y el total en KB, y sale con código 1 si `total > INITIAL_BUDGET_BYTES`.

- [ ] Escribir `test/check-size.test.ts`. Cada test arma su `dist` en un directorio temporal (`mkdtempSync`). Los bytes incompresibles salen de un generador con semilla fija, para que sean deterministas:
  - `lists scripts, modulepreloads and stylesheets once`: un HTML con los tres tipos y un script repetido da 3 rutas.
  - `ignores absolute urls`: `https://x.test/a.js` no aparece.
  - `sums gzip sizes of the initial assets`: dos archivos chicos; `total` es la suma de `gzipSync(...).length` de cada uno.
  - `exceeds the budget with 150 KB of incompressible js`: `total > INITIAL_BUDGET_BYTES`.
  - `fails when a listed asset is missing`: lanza un error que nombra la ruta.
- [ ] Correr `pnpm exec vitest run test/check-size.test.ts`. Se espera FAIL porque el módulo no existe.
- [ ] Implementar `scripts/check-size.ts`. Correr el test: PASS en los 5.
- [ ] Correr `pnpm build && node scripts/check-size.ts`. Se espera verde, con el total impreso.
- [ ] Mostrar `lighthouserc.cjs` al usuario y crearlo:
  - `chromePath` = `require('playwright').chromium.executablePath()`.
  - `collect: { staticDistDir: './dist', numberOfRuns: 3, chromePath }`.
  - `assert: { aggregationMethod: 'median', assertions: {...} }`, todas `error`: `largest-contentful-paint` ≤ 2500, `cumulative-layout-shift` ≤ 0.1, `total-blocking-time` ≤ 200, `resource-summary:script:size` ≤ 102400, `resource-summary:stylesheet:size` ≤ 102400 y `resource-summary:font:size` ≤ 61440 (con `maxNumericValue`).
  - Comentarios: por qué TBT y no INP; por qué el total JS + CSS lo revisa `check-size`; que nunca se usa `upload`.
  - Si Chromium no arranca con los flags por defecto de lhci, agregar `collect.settings.chromeFlags: '--headless=new'`, y nada más.
- [ ] Correr `pnpm exec lhci collect && pnpm exec lhci assert`. Se espera verde.
- [ ] Foco 3: correrlo dos veces y comprobar que en `.lighthouseci/` hay exactamente 3 reportes `lhr-*.json`.
- [ ] Prueba negativa, revertida: un módulo en `src/ui/` que exporta un string de 150 KB incompresible y que `main.ts` importa. `check-size` falla y `lhci assert` falla en `resource-summary:script:size`. Mostrar las dos salidas.
- [ ] `pnpm check` en verde. Commit: `test: agregar Lighthouse CI y chequeo de tamaño inicial`.

### Tarea 6: licencias

**Archivos:**
- Crear: `scripts/check-licenses.ts`, `scripts/licenses-exceptions.json` (con `[]`) y `test/check-licenses.test.ts`.
- Modificar: `vite.config.ts` (`build.license: { fileName: '.vite/license.json' }`).

**Interfaces:**
- Produce, en `scripts/check-licenses.ts`:
  - `ALLOWED_INSTALLED`: `['MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Apache-2.0', 'BlueOak-1.0.0', 'CC0-1.0', 'Unlicense', 'Python-2.0', 'CC-BY-4.0', 'MPL-2.0']`
  - `ALLOWED_BUNDLED`: la misma lista sin `MPL-2.0` ni `CC-BY-4.0`.
  - `isAllowed(expression: string, allowed: readonly string[]): boolean`: `OR` pasa si alguna está permitida; `AND` exige todas; quita paréntesis externos. Vacío, `Unknown`, `SEE LICENSE IN …` y lo que no esté en la lista devuelven `false`. *Contribución del usuario (modo aprendizaje): Claude deja la firma y los tests, y el usuario escribe el cuerpo si quiere.*
  - `interface LicenseException { package: string; license: string; source: string; date: string }`: `package` es `nombre@versión`.
  - `checkInstalled(report: Record<string, { name: string; versions: string[]; license: string }[]>, exceptions: LicenseException[]): string[]`: recibe la salida de `pnpm licenses list --json` y devuelve un error por paquete que no pasa. Una excepción vale solo para su `nombre@versión` exacto.
  - `checkBundled(bundled: { name: string; version: string; identifier?: string }[], vite: { name: string; version: string }, thirdParty: string): string[]`: recibe `dist/.vite/license.json`. Exige que cada paquete, más `vite`, tenga licencia en `ALLOWED_BUNDLED` y una línea `^<nombre> <versión> — ` en `THIRD_PARTY_LICENSES`.
  - Si se corre como script: ejecuta `pnpm licenses list --json`, lee `dist/.vite/license.json`, `node_modules/vite/package.json`, `THIRD_PARTY_LICENSES` y las excepciones, imprime los errores y sale con código 1 si hay alguno. Si falta `license.json`, el error dice que hay que correr `vite build` antes.

- [ ] Escribir `test/check-licenses.test.ts`:
  - `isAllowed`: `MIT` sí; `(MIT OR GPL-3.0)` sí; `MIT AND Zlib` no (falta `Zlib`); `GPL-3.0` no; `''`, `Unknown` y `SEE LICENSE IN LICENSE.md` no.
  - `checkInstalled`: un reporte todo MIT da `[]`; uno con `GPL-3.0` da un error que nombra el paquete y la licencia; el mismo con una excepción para `pkg@1.0.0` da `[]`; la excepción para `pkg@0.9.0` no cubre `pkg@1.0.0`.
  - `checkBundled`: svelte y vite en `THIRD_PARTY_LICENSES` con su versión da `[]`; la versión de svelte distinta da un error; falta la sección de vite da un error aunque `license.json` no la liste; un paquete sin `identifier` da un error; un paquete `MPL-2.0` da un error.
- [ ] Correr `pnpm exec vitest run test/check-licenses.test.ts`. Se espera FAIL porque el módulo no existe.
- [ ] Ofrecerle al usuario escribir el cuerpo de `isAllowed`. Si no quiere, lo escribe Claude.
- [ ] Implementar el resto. Correr el test: PASS en todos.
- [ ] Agregar `build.license` a `vite.config.ts`. Correr `pnpm build && node scripts/check-licenses.ts`.
  - Si aparecen licencias fuera de la lista, mostrarlas con su paquete y su origen, y parar: decide el usuario si van a la lista o a las excepciones.
  - Si `THIRD_PARTY_LICENSES` no calza con el bundle, corregirlo.
- [ ] Prueba negativa, revertida: borrar la sección de svelte de `THIRD_PARTY_LICENSES`. El script falla nombrando `svelte 5.59.1`.
- [ ] `pnpm check` en verde. Commit: `chore: agregar chequeo de licencias del bundle y las dependencias`.

### Tarea 7: `pnpm verify`, hook y documentos

**Archivos:** modificar `package.json` y `README.md`. El usuario crea `.githooks/pre-push`.

- [ ] Correr `pnpm audit --audit-level high`. Si hay un aviso `high` o `critical`, parar: decide el usuario (spec, sección 6).
- [ ] Script `verify`, exactamente:
  `pnpm check && pnpm audit --audit-level high && vite build && node scripts/check-licenses.ts && node scripts/check-size.ts && vitest run --project browser && playwright test && lhci collect && lhci assert`
- [ ] Script `prepare`: `git config core.hooksPath .githooks`.
- [ ] Correr `systemd-run --user --wait --pipe -p MemoryMax=3G -p MemorySwapMax=0 --working-directory=$PWD bash -c 'time pnpm verify'`. Se espera verde, `real` menor a 5 min y el `Memory peak` que imprime systemd-run. Si el pico pasa de ~2 GB, bajar `workers` y repetir.
- [ ] Darle al usuario el contenido de `.githooks/pre-push` del spec y el comando `! chmod +x .githooks/pre-push && pnpm run prepare`.
- [ ] Foco 5: comprobar que `git config core.hooksPath` dice `.githooks` y que `test -x .githooks/pre-push` pasa.
- [ ] Prueba del hook: romper `test/headers.test.ts` (cambiar un valor esperado) y correr `git push --dry-run origin chore/chequeo-completo`. Se espera que el hook corra `verify` y rechace el push. Si `--dry-run` no corre el hook, pedirle permiso al usuario para un push real con el test roto (el hook lo rechaza antes de enviar nada). Mostrar la salida y revertir.
- [ ] README: `pnpm verify` en los comandos, la instalación de Chromium en requisitos (`pnpm exec playwright install chromium`) y una línea sobre el hook.
- [ ] `pnpm check` en verde. Commit: `chore: agregar pnpm verify y hook pre-push`.
- [ ] Revisar la rama contra las ADR 0003, 0005, 0008 a 0013 y `docs/requisitos.md`. Anotar el estado en el issue 5. Mostrarle al usuario el título y el cuerpo del PR, con el formato del PR #15 (todavía no hay plantilla). En la sección de tests no escritos: las pruebas negativas de las tareas 2, 4, 5, 6 y 7 son manuales.
