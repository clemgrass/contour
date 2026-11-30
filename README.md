# Contour

Quita el fondo de tus fotos en el navegador. Las fotos nunca salen del equipo. Gratis, sin cuentas, código MIT.

> En construcción. Todavía no quita fondos.

## Requisitos
- Node: la versión de `.node-version`.
- pnpm: la versión de `packageManager` en `package.json`.
- Chromium de Playwright, para `pnpm verify`: `pnpm exec playwright install chromium`.

## Comandos
```sh
pnpm install --frozen-lockfile   # instala lo que fija el lockfile
pnpm dev                         # servidor de desarrollo
pnpm build                       # compila el sitio en dist/
pnpm build:e2e                   # build de pruebas con FakeSegmenter, para Playwright
pnpm preview                     # sirve dist/ en local
pnpm check                       # chequeo rápido: formato, lint, tipos, zonas y tests en Node
pnpm verify                      # chequeo completo: check, audit, licencias, tamaño, Chromium, Playwright y Lighthouse
pnpm format                      # formatea el código con Prettier
pnpm test                        # todos los tests de Vitest, en Node y en Chromium
```

Playwright corre contra el build de pruebas (`pnpm build:e2e`, en `node_modules/.contour-e2e/`), donde "Elegir fotos" funciona con `FakeSegmenter`. Lighthouse CI mide el de producción, en `dist/`.

`pnpm install` activa el hook `.githooks/pre-push`, que corre `pnpm verify` antes de cada push.

## CI
Cada PR corre tres checks en GitHub Actions. Los tres son obligatorios para el merge:
- `verify`: lo mismo que `pnpm verify`.
- `zizmor`: audita la seguridad de `.github/workflows/`.
- `title`: el título del PR sigue Conventional Commits, porque es el mensaje del commit en `main`.

Dependabot abre los lunes un PR agrupado para npm y otro para GitHub Actions, con versiones de al menos 7 días. Las actualizaciones de seguridad llegan de inmediato.

## Deploy
Cloudflare Workers sirve `dist/` como archivos estáticos, sin código de Worker (ADR 0001). Lo despliega Workers Builds: GitHub no guarda ningún token de Cloudflare.

Tres ambientes, con el mismo build y las mismas cabeceras (`public/_headers`):
- **Local:** `pnpm build && pnpm preview`.
- **Preview:** cada PR. Workers Builds comenta la URL en el PR.
- **Producción:** cada merge a `main`, en `https://contour.<subdominio>.workers.dev`.

### Configuración inicial (una vez)
1. En el panel de Cloudflare, crea un Worker llamado `contour` (el nombre de `wrangler.jsonc`). Cualquier plantilla sirve: el primer deploy la reemplaza.
2. En Settings > Builds, conéctalo al repo:
   - Rama de producción: `main`.
   - Comando de build: `pnpm build`.
   - Comando de deploy: `npx wrangler deploy`.
   - Comando de preview: `npx wrangler preview`.
   - Builds de ramas que no son de producción: activados.
3. En GitHub, crea la variable `PRODUCTION_URL` con la URL de producción (Settings > Secrets and variables > Actions > Variables).
4. **Origen del sitio.** En Cloudflare, en el Worker > Settings > Build > Variables and secrets, crea la variable de build `SITE_URL` con la misma URL de producción, sin barra final.
   - Sale en `canonical`, `hreflang`, Open Graph, `robots.txt` y el sitemap (`docs/specs/2026-11-29-seo.md`).
   - Si falta en `main`, el build falla a propósito, para no publicar un canonical inventado.
   - En los previews, Cloudflare no pasa las variables de build ([cloudflare/developer-platform#94](https://github.com/cloudflare/developer-platform/issues/94), abierto). Ahí el canonical usa `https://contour.invalid` y el log lo avisa. Los previews traen `noindex`, así que Google no lo ve.
   - En local y en la CI vale `http://localhost:4173`.

Workers Builds usa el Node de `.node-version`, el pnpm de `packageManager` y el wrangler del `package.json`.

### Smoke
Después de cada push a `main`, el workflow `smoke` espera a que producción sirva ese commit (`/version.json`). Después revisa:
- la página y sus assets;
- las cabeceras, contra `public/_headers`;
- que `_headers`, `.assetsignore` y `.vite/` no se publiquen;
- `/en/`, la redirección de `/en` a `/en/`, y que ninguna página traiga `X-Robots-Tag`;
- que `robots.txt` y `sitemap.xml` apunten a esa misma URL.

Para correrlo contra un preview, con el sha completo de 40 caracteres (`git rev-parse HEAD`):

```sh
pnpm smoke <url-del-preview> <sha>
```

En local, contra `pnpm preview`, los tres chequeos de 404 fallan: `vite preview` sirve esos archivos y Cloudflare no.

Contra un preview fallan tres chequeos más, y está bien:
- los previews traen `X-Robots-Tag: noindex`;
- `robots.txt` y el sitemap apuntan a producción.

### Search Console
Sirve para saber si Google indexa `/` y `/en/`, y con qué búsquedas aparece Contour. No carga nada en el equipo de quien usa la app (ADR 0007).
1. En [Search Console](https://search.google.com/search-console), agrega una propiedad de tipo **prefijo de URL** con la URL de producción. En `workers.dev` no se puede usar una propiedad de dominio, porque no controlas el DNS.
2. Elige la verificación por **etiqueta HTML** y copia el `content` de la meta `google-site-verification`.
   - No uses el archivo HTML: Cloudflare redirige `/googleXXX.html` a `/googleXXX`, y Google no sigue esa redirección.
3. Agrega la etiqueta al `<head>` de `index.html` con un PR. Después del deploy, toca "Verificar".
4. En Sitemaps, envía `sitemap.xml`.
5. Unos días después, revisa `/` y `/en/` con "Inspección de URLs".

La propiedad queda en una cuenta de Google. Agrega a otra persona como propietaria, para que no dependa de una sola cuenta.

### Volver atrás
1. Vuelve a una versión anterior:
   - **Panel:** Worker > Deployments > ⋯ > Rollback.
   - **Terminal:** `pnpm exec wrangler rollback [VERSION_ID] --message "motivo"`. Sin ID, vuelve a la versión anterior.
2. Corre el workflow `smoke` a mano (Actions > Smoke > Run workflow) con el `sha` de la versión restaurada.

Se puede volver a cualquiera de las 100 versiones más recientes; las de más de 30 días pueden no estar. Un rollback no cambia `main`: el próximo merge despliega encima. Para que el arreglo dure, revierte el commit con un PR.

## Fuente
La interfaz usa Figtree (OFL-1.1), recortada a los caracteres de `scripts/font/chars.txt` y a los pesos 400–700. `scripts/font/build.py` genera `src/ui/fonts/figtree.woff2` y las métricas de la fuente de respaldo en `src/ui/styles/font-fallback.css`. Los dos archivos están versionados: el build no los regenera.

Para regenerarlos, por ejemplo después de agregar un carácter a `chars.txt`:
1. Baja `ofl/figtree/Figtree[wght].ttf` y `ofl/roboto/Roboto[wdth,wght].ttf` de [google/fonts](https://github.com/google/fonts) a una carpeta fuera del repo.
2. Ten Liberation Sans, que tiene las métricas de Arial. En Linux suele estar en `/usr/share/fonts/liberation/`.
3. Corre, con [uv](https://docs.astral.sh/uv/):

   ```sh
   uv run --no-project --with 'fonttools[woff]==4.69.1' python -I \
     scripts/font/build.py <Figtree[wght].ttf> <LiberationSans-Regular.ttf> <Roboto[wdth,wght].ttf>
   ```

Si `chars.txt` tiene un carácter que Figtree no trae, el script falla y lo nombra. `test/font.test.ts` falla si el diccionario usa un carácter que no está en `chars.txt`.

## Imágenes para compartir
`public/og-es.png` y `public/og-en.png` son la vista previa que muestran WhatsApp y las redes al compartir el enlace, una por idioma. Las genera `node scripts/og.ts` desde `scripts/og/template.html`, con los textos del diccionario. Están versionadas: si cambias el titular o la bajada, vuelve a correr el script.

## Documentos
- `docs/requisitos.md`: qué hace la app y por qué.
- `docs/decisiones/`: las decisiones de arquitectura (ADR).
- `AGENTS.md`: cómo se trabaja en el proyecto.

## Licencia
MIT, en `LICENSE`. El código de terceros que se distribuye está en `THIRD_PARTY_LICENSES`.
