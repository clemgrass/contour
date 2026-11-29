# Chequeo completo: `pnpm verify` y hook `pre-push` (issue 5)

## Qué y por qué
`pnpm verify` es la red completa antes de cada push, y la misma que correrá la CI (issue 6). Suma a `pnpm check` lo que necesita un navegador real o la red: componentes en Chromium, la página compilada con su CSP y axe, los presupuestos de rendimiento, `pnpm audit` y las licencias. El hook `pre-push` lo corre para que nada roto llegue a GitHub. Lo piden las ADR 0003, 0009, 0010, 0011 y 0013.

**Listo cuando:** `pnpm verify` corre en menos de 5 min y un push con un test roto es rechazado.

**Fuera de alcance:** el workflow de CI (issue 6). `wrangler.jsonc`, deploy, smoke y Observatory (issue 8). `pnpm eval` y `FakeSegmenter` (llegan con el motor). La traza de INP durante un lote (llega con el lote). Cobertura.

**Antiobjetivos:** que `pnpm check` se vuelva lento (sigue < 30 s y sin navegador). Que un chequeo pase en verde sin haber probado nada (por ejemplo, sin CSP servida o sin tests encontrados). Que algo se envíe fuera del equipo: Lighthouse CI no sube reportes.

## Enfoques para probar la CSP
`_headers` todavía no existe y `vite preview` no lo lee.
- **A. Adelantar `public/_headers` del issue 8.** Elegido por el usuario (2026-11-29). Un plugin chico hace que `vite preview` aplique ese archivo. Las cabeceras viven en un solo lugar y el test prueba las de producción.
- **B. Copiar la CSP en la config de Playwright.** Descartado: dos copias que se desincronizan.
- **C. Servir con `wrangler dev`.** Descartado: obliga a instalar wrangler y adelantar casi todo el issue 8.

## Versiones
Revisadas en el registro de npm el 2026-11-29. Cada una es la más nueva que acepta `minimumReleaseAge` (7 días).

| Paquete | Versión | Publicada | Licencia | Notas |
|---|---|---|---|---|
| @vitest/browser-playwright | 5.1.1 | 2026-11-18 | MIT | igual a `vitest` 5.1.1 (peer exacto). La 5.1.2 tiene 4 días |
| playwright | 1.65.1 | 2026-11-13 | Apache-2.0 | provider de Vitest Browser Mode |
| @playwright/test | 1.65.1 | 2026-11-13 | Apache-2.0 | misma versión que `playwright` |
| @axe-core/playwright | 4.14.0 | 2026-10-15 | MPL-2.0 | la 4.14.1 tiene 5 días. Solo desarrollo, no se distribuye |
| @lhci/cli | 0.16.1 | 2026-11-11 | Apache-2.0 | Node `>=22.19`. Trae Lighthouse 13.6.0 |

- Chromium lo descarga Playwright (`pnpm exec playwright install chromium`) en `~/.cache/ms-playwright`. No es un paquete npm. Lo corre el usuario y queda en el README.
- **Un solo Chromium para todo** (*decisión de Claude*): Vitest, Playwright y Lighthouse usan el de Playwright. Lighthouse lo recibe por `chromePath`, calculado con `chromium.executablePath()` de `playwright`. Así nada depende de un Chrome instalado en la máquina.

## Diseño

### 1. Cabeceras: `public/_headers` y `vite preview`
- `public/_headers`, en el formato de Cloudflare. Vite lo copia a `dist/`. Una sola regla `/*` con lo que fija la ADR 0010:
  ```
  /*
    Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types svelte-trusted-html
    Referrer-Policy: no-referrer
    Permissions-Policy: camera=(), microphone=(), geolocation=()
    X-Content-Type-Options: nosniff
  ```
- **Trusted Types:** Svelte 5 crea su propia política, `svelte-trusted-html` (`node_modules/svelte/src/internal/client/dom/reconciler.js`). Es la única permitida. Si una librería futura necesita otra, se agrega en su PR.
- **`style-src`** no se declara y cae en `default-src 'self'`. Los atributos `style="..."` de las plantillas quedan bloqueados; `style:` de Svelte usa CSSOM y funciona. Si los tests muestran otra violación, se resuelve con una ADR (consecuencia de la ADR 0010).
- **Parser:** `scripts/headers.ts` exporta `parseHeaders(text)` y `headersFor(rules, path)`. Soporta rutas exactas y el comodín `*` al final, que es lo que usa el proyecto. Una línea que no entiende es un error, no se ignora.
- **Plugin:** en `vite.config.ts`, `configurePreviewServer` lee `dist/_headers` y aplica las cabeceras a cada respuesta. Si el archivo falta, `vite preview` falla: así Playwright nunca prueba una página sin CSP.
- Solo en `preview`, no en `dev` (*decisión de Claude*): el servidor de desarrollo inyecta estilos y scripts en línea, y con la CSP no funcionaría.
- Tests en Node (`test/headers.test.ts`): feliz (el `_headers` real produce la CSP esperada para `/` y para `/assets/x.js`), borde (comentarios con `#`, líneas vacías, una ruta exacta junto a `/*`), negativo (una cabecera sin ruta antes, o una línea mal formada, lanzan error).

### 2. Nivel 2: Vitest Browser Mode
- `vite.config.ts` pasa a `test.projects` con dos proyectos:
  - `node`: lo de hoy, excluyendo `**/*.browser.test.ts`.
  - `browser`: `src/**/*.browser.test.ts`, provider `playwright()` de `@vitest/browser-playwright`, Chromium headless, una instancia.
- **Sufijo `.browser.test.ts`** (*decisión de Claude*): deja claro dónde corre cada test sin depender de la carpeta.
- Primer test: `src/ui/App.browser.test.ts` monta `App` con `mount` de Svelte y comprueba que el `h1` dice "Contour". Sin `vitest-browser-svelte`: `mount` y `unmount` bastan y es una dependencia menos (*decisión de Claude*).
- `pnpm check` corre solo `vitest run --project node`. `pnpm test` sigue corriendo todo.

### 3. Nivel 3: Playwright sobre el build
- `playwright.config.ts`: `testDir: 'test/e2e'`, `retries: 0`, `forbidOnly: true`, `fullyParallel: true`, `workers: 2` (*decisión de Claude*: el hook corre sin límite de memoria y systemd-oomd mata la terminal entera si la RAM se agota). `webServer` corre `vite preview --port 4173 --strictPort` sobre el `dist/` que ya compiló `verify` (no recompila).
- **Dos proyectos** (*decisión de Claude*): `Desktop Chrome` y `Pixel 7`, ambos con Chromium. El layout móvil es prioridad (AGENTS.md).
- **Fixture que falla ante la CSP** (`test/e2e/fixtures.ts`): extiende `test` de Playwright.
  - Antes de cada test, `addInitScript` registra los eventos `securitypolicyviolation` en `window`.
  - También guarda los mensajes de consola de error que mencionen "Content Security Policy" o "Trusted Type".
  - Al terminar, el test falla si hubo alguno, con la directiva y la URL bloqueada en el mensaje.
- Tests (`test/e2e/home.spec.ts`):
  - **Feliz:** la página carga, muestra el `h1` y no hay violaciones de CSP.
  - **Cabeceras:** la respuesta de `/` trae `Content-Security-Policy` igual a la de `_headers`. Evita el falso verde de una página servida sin CSP.
  - **axe:** `@axe-core/playwright` con las etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` y `wcag22aa` (ADR 0012). Cero violaciones.
  - **Lo que inyecta la herramienta** (*decisión de Claude*): axe corre su código dentro de la página y podría disparar Trusted Types por su cuenta. Las violaciones de la app se revisan antes de llamar a axe. Si axe mismo dispara una, el test de axe la ignora solo si su `sourceFile` no es del sitio, y lo dice en un comentario. Nunca se usa `bypassCSP`.
  - **Negativo del fixture:** un test que navega a la página, ejecuta un script que viola la CSP (por ejemplo, `eval`) y comprueba que el fixture lo detecta. Prueba que el detector no está ciego.

### 4. Lighthouse CI
- `lighthouserc.cjs` (CommonJS, porque `@lhci/cli` carga la config con `require`).
- `collect`: `staticDistDir: './dist'` (el servidor de lhci comprime con gzip, así que mide tamaños comprimidos; verificado en `@lhci/cli` 0.16.1, `src/collect/fallback-server.js`), `numberOfRuns: 3` con la mediana (`aggregationMethod: 'median'`), preset móvil por defecto de Lighthouse, `chromePath` de Playwright.
- `assert`, todas con nivel `error`:
  - `largest-contentful-paint` ≤ 2500 ms, `cumulative-layout-shift` ≤ 0,1.
  - `total-blocking-time` ≤ 200 ms, como sustituto de INP en el laboratorio (Lighthouse no mide INP sin interacción).
  - `resource-summary:script:size` ≤ 102400, `resource-summary:stylesheet:size` ≤ 102400, `resource-summary:font:size` ≤ 61440.
- **JS + CSS juntos ≤ 100 KB:** Lighthouse no suma tipos (Lighthouse 13.6.0 ya no trae auditorías de `budget`; verificado en el paquete). Lo revisa `scripts/check-size.ts`: lee `dist/index.html`, toma los scripts, `modulepreload` y hojas de estilo que carga, los comprime con gzip y falla si la suma pasa de 102400 bytes (*decisión de Claude*). Tests en Node con un `dist` de ejemplo en `test/fixtures/size/`.
- **Sin subida:** se corre `lhci collect` y `lhci assert`, nunca `autorun` ni `upload`. Los reportes quedan en `.lighthouseci/`, que va a `.gitignore`.
- **Sin CSP en Lighthouse:** el servidor de lhci no lee `_headers`. Está bien: Lighthouse mide rendimiento y la CSP la prueba Playwright.

### 5. Licencias (ADR 0003)
`scripts/check-licenses.ts`, dos revisiones:
- **Todas las dependencias** (`pnpm licenses list --json`, producción y desarrollo): cada licencia está en la lista permitida. Lista inicial: MIT, ISC, BSD-2-Clause, BSD-3-Clause, 0BSD, Apache-2.0, BlueOak-1.0.0, CC0-1.0, Unlicense, Python-2.0, CC-BY-4.0 y MPL-2.0. Si al instalar aparece otra, decide el usuario.
- **Lo que llega a `dist/`:** el build emite `dist/.vite/license.json` con `build.license` de Vite 8, que lista solo los paquetes que quedaron en el bundle. Así se va lo que sobra (acorn, magic-string), que `--prod` sí listaba. Cada paquete del bundle tiene que:
  - tener una licencia permisiva, sin MPL ni CC-BY (lista más corta);
  - aparecer en `THIRD_PARTY_LICENSES` con su nombre y versión exactos.
- **Lo que se escapa:** Vite siempre está en la lista exigida, porque inyecta su polyfill de `modulepreload` y su helper `__vitePreload`, que no aparecen en `license.json`.
- **Expresiones de licencia** (*decisión de Claude*): `A OR B` pasa si alguna está permitida; `A AND B` exige todas. `Unknown`, `SEE LICENSE IN …` y lo que no sea SPDX fallan.
- **Excepciones revisadas a mano:** `scripts/licenses-exceptions.json`, con `paquete@versión`, la licencia verificada, la URL donde se verificó y la fecha. Empieza vacío. Cada entrada la aprueba el usuario. Va atada a la versión: al actualizar el paquete, se revisa de nuevo.
- Falla con un mensaje que nombra el paquete y qué falta.
- La lógica es una función pura con tests en Node (feliz, versión distinta en `THIRD_PARTY_LICENSES`, licencia no permitida, falta Vite). El script solo lee los archivos y la llama.
- `dist/.vite/license.json` se publicaría con el sitio. No tiene nada privado. El issue 8 decide si lo excluye con `.assetsignore`.

### 6. `pnpm audit`
- `pnpm audit --audit-level high`, producción y desarrollo (*decisión de Claude*). Las herramientas de desarrollo corren en la máquina y en la CI, así que también importan. `high` y no `moderate`, porque lhci arrastra paquetes viejos (express 4, inquirer) con avisos moderados que bloquearían cada push sin un riesgo real para el sitio.
- Necesita red. Sin conexión, `pnpm verify` falla. Es aceptable: el push también necesita red.
- **Sin excepciones al empezar.** Si aparece un aviso `high` sin parche, para todo y decide el usuario: esperar el parche, cambiar la dependencia o ignorar ese aviso con `auditConfig.ignoreGhsas` en `pnpm-workspace.yaml`, con un comentario que diga el motivo y la fecha. Claude nunca se salta el hook.

### 7. Scripts
- `check`: igual que hoy, con `vitest run --project node`.
- `verify`, cortando al primer error, de lo rápido a lo lento:
  `pnpm check && pnpm audit --audit-level high && vite build && node scripts/check-licenses.ts && node scripts/check-size.ts && vitest run --project browser && playwright test && lhci collect && lhci assert`
- Los scripts de `scripts/` son TypeScript y corren con Node 26 sin compilar. Los revisa el proyecto `tsconfig.node.json` y ESLint.
- `prepare`: `git config core.hooksPath .githooks`.

### 8. Hook `pre-push`
- `.githooks/pre-push`, ejecutable:
  ```sh
  #!/bin/sh
  # Corre el chequeo completo antes de cada push (ADR 0013).
  exec pnpm verify
  ```
- **Lo crea el usuario.** CLAUDE.md prohíbe a Claude tocar `.githooks/`, aunque la ADR 0013 diga que lo crea esta tarea. Claude le da el contenido y el comando `chmod +x`.

### 9. Documentos
- README: `pnpm verify`, la instalación de Chromium y qué hace el hook.
- `.gitignore`: `.lighthouseci/`, `test-results/`, `playwright-report/`.

## Proceso
- El usuario instala con el comando que le da Claude. Con `strictDepBuilds`, si algún paquete trae script de instalación, la instalación falla y decide el usuario.
- `_headers` y `lighthouserc.cjs` se muestran antes de crearlos (CLAUDE.md).
- Mientras se construye, Claude corre `verify` con `systemd-run` y `MemoryMax`, y mide el pico de RAM. Si pasa de ~2 GB, se baja `workers` o se ajusta antes de cerrar.

## Cómo se verifica
- `time pnpm verify` dura menos de 5 min. `time pnpm check` sigue bajo 30 s.
- Pruebas negativas, una vez cada una y revertidas, con su salida en la sesión:
  - Un test de Vitest roto: `git push` es rechazado por el hook.
  - Un `<script>` en línea en `index.html`: Playwright falla por la CSP.
  - Una violación que `svelte-check` no ve (por ejemplo, contraste bajo con una clase CSS): axe falla.
  - Un módulo de más de 100 KB en el JS inicial: `check-size` y Lighthouse fallan.
  - Borrar la sección de Svelte de `THIRD_PARTY_LICENSES`: el chequeo de licencias falla.
  - Borrar `dist/_headers` y correr Playwright: `vite preview` falla.

## Queda para quien construye
- Los nombres exactos de los archivos de tests y fixtures.
- El texto de los mensajes de error, mientras nombren qué falló y cómo arreglarlo.
- La forma de leer `index.html` en `check-size` (una expresión regular basta: el HTML lo genera Vite).
