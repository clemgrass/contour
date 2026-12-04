# Privacidad en su propia página (#80)

Estado: aprobada por el usuario, 2026-12-04.

## Qué y por qué
El #75 (PR #79) puso la privacidad como una sección al final del inicio. El usuario decidió (2026-12-04) que tenga su propia página y que solo se lea ahí: el inicio queda enfocado en quitar el fondo. Va antes del #76, porque "Borrar" vivirá en esa página. Parte del #30.

El contenido no cambia: es el de `docs/specs/2026-12-03-privacidad.md` (textos, rutas de los navegadores, enlaces). Esta spec cambia dónde está y cómo se llega.

## Decisiones del usuario (2026-12-04)
- **Una página propia;** el inicio ya no trae la sección.
- **En el inicio queda** la línea del candado con su enlace y, en escritorio, "Privacidad" en la barra (lo propuesto por Claude; el usuario dijo "hagámoslo").
- **Con fotos cargadas** (en cola, procesando o listas), tocar un enlace a Privacidad muestra un aviso: se perderán las fotos y todo su progreso. La persona confirma o se queda.

## Opciones
- **A. Página prerenderizada, en la misma pestaña, con aviso si hay fotos** (elegida). Es lo estándar; el aviso protege lo cargado.
- **B. Página en otra pestaña cuando hay fotos.** Descartada por el usuario: prefirió el aviso.
- **C. Seguir como sección del inicio** (#75). Descartada: el inicio pierde foco.

## Comportamiento

### Las páginas
- `/privacidad/` en español y `/en/privacy/` en inglés (ADR 0019: un idioma por URL, sin redirigir). Las escribe el prerender, como `/` y `/en/`: se leen sin JS.
- Llevan la barra superior. En ellas, la marca "Contour" enlaza al inicio de su idioma, y arriba del título va "← Volver a Contour" / "← Back to Contour".
- El chip de idioma lleva a la página de privacidad del otro idioma. El aviso de idioma (`LangHint`) sugiere esa misma página.
- Título `<h1>` "Privacidad" / "Privacy". "Cómo borrar lo guardado" pasa a `<h2>`.
- El contenido es el del #75, sin cambios de texto.
- `<head>`: título "Privacidad · Contour" / "Privacy · Contour", descripción propia, `canonical`, `hreflang` entre las dos y `x-default` a la de inglés (como el inicio, ADR 0019), la misma imagen `og`. Sin el JSON-LD de la app. El manifest y los íconos, como en el inicio (#72).
- Entran en `sitemap.xml` y en la lista del service worker sin conexión (#53).

Descripciones (≤ 160 caracteres):
- es: "Qué hace Contour con tus fotos, qué guarda tu navegador y cómo borrarlo. Todo ocurre en tu equipo."
- en: "What Contour does with your photos, what your browser keeps and how to delete it. Everything happens on your device."

### El inicio
- Sale la sección de privacidad, y con ella el arreglo del historial (`jumpTo`): un enlace a otra página no se mezcla con la foto abierta.
- Llevan a `/privacidad/` (o `/en/privacy/`): la línea del candado, "Privacidad" en la barra de escritorio y el enlace de la pregunta de "Guardar".
- El espacio que deja `LangHint` al final se queda: sigue protegiendo lo último del inicio.

### El aviso con fotos cargadas
- Aparece si hay al menos una foto en el lote, en cualquier estado, y se toca un enlace a Privacidad.
- Es un `<dialog>` modal dentro de la página, como el de calidad (`QualityDialog.svelte`). No `confirm()`.
- Textos:
  - Título: "¿Salir a Privacidad?" / "Leave for Privacy?"
  - Cuerpo: "Se perderán tus fotos y todo su progreso, también las que están en cola. Descarga antes las que quieras conservar." / "Your photos and all their progress will be lost, including the ones in the queue. Download the ones you want to keep first."
  - Botones: "Salir" (primario) y "Quedarme" / "Leave" and "Stay".
- "Salir" navega en la misma pestaña, sin el aviso del navegador (`beforeunload`): la persona ya confirmó.
- "Quedarme", Esc o un clic fuera cierran el aviso; el foco vuelve al enlace.
- *Decisión de Claude:* Ctrl, Cmd o Mayús + clic, o el botón del medio, abren otra pestaña y no muestran el aviso: no se pierde nada.
- Sin fotos, el enlace navega directo.

### Lo que no entra
- "Borrar" y el tamaño de lo guardado (#76). Al estar en otra página, puede haber otra pestaña procesando: el #76 decide cómo se entera (por ejemplo, Web Locks).

## Restricciones
- Nada sale del equipo (ADR 0007); la CSP no cambia.
- JS y CSS iniciales del inicio ≤ 100 KB comprimidos (ADR 0011). La página de privacidad no carga el código de la app: es texto, el tema, el chip de idioma y el aviso de idioma.
- Sin paquetes nuevos y sin router: son páginas estáticas.

## Antiobjetivos
- Perder fotos sin avisar al ir a Privacidad.
- Dos avisos seguidos (el de la página y el del navegador).
- La privacidad repetida en el inicio.
- Que la página de privacidad descargue el motor o el modelo.

## Cómo se verifica
- **Node:** `pagePath`/rutas de privacidad por idioma; la descripción ≤ 160 caracteres; `sitemapXml` con las cuatro URL; la lista sin conexión con las dos páginas.
- **e2e (Playwright, escritorio y celular):**
  - `/privacidad/` y `/en/privacy/`: el `<h1>`, el contenido, el `canonical` y los `hreflang`; también sin JS;
  - el chip de idioma y "Volver a Contour";
  - el inicio ya no trae la sección; la línea del candado, la barra y la pregunta de "Guardar" llevan a la página;
  - con fotos cargadas: el aviso aparece; "Quedarme" deja todo igual y devuelve el foco; "Salir" navega sin el aviso del navegador;
  - sin fotos: navega directo;
  - la página no pide `/modelo/` ni el worker del motor;
  - axe sin violaciones en la página y con el aviso abierto.
- **Capturas** en escritorio y celular.

## Al construir (2026-12-04)
- *Decisión de Claude:* "Volver a Contour" lleva la flecha como ícono SVG, no como "←": ese carácter no está en el recorte de Figtree (`test/font.test.ts`).
- Una segunda plantilla de Vite, `privacy.html`, con su propia entrada (`src/ui/privacy-main.ts`): la página no carga la app (33,8 KB iniciales; el inicio, 55,3 KB). El prerender la llena por idioma y la borra de `dist/`.
- En `vite dev` la página se ve en `/privacy.html`; `/privacidad/` existe solo en el build.

## Lo que queda a quien construya
- Si la página de privacidad tiene su propio punto de entrada de Vite o comparte el del inicio con un componente raíz distinto.
- El diseño de la página con los tokens (se revisa en la auditoría visual, #23).
