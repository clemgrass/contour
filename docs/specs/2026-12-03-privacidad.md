# Sección de privacidad (#75)

Estado: aprobada por el usuario, 2026-12-03.

*Actualización (2026-12-04, #80):* la privacidad pasa a su propia página, `/privacidad/` y `/en/privacy/` (`docs/specs/2026-12-04-pagina-privacidad.md`). El contenido sigue siendo el de esta spec; lo que aquí dice "al final de la página", el ancla y `jumpTo` ya no rige.

## Qué y por qué
La promesa de privacidad tiene que estar escrita en la página y ser verificable (ADR 0007). Es la primera parte del #30 y del paso 5 de `docs/specs/2026-11-29-app.md`, que ya fija el contenido (sección "Privacidad"). Esta spec fija lo que esa no dice: los textos exactos, cómo borrar a mano y los enlaces.

## Decisiones del usuario
- **2026-11-30 (#51):** la sección explica cómo borrar a mano la calidad guardada, de la forma más estándar, en los navegadores más comunes de computador, iPhone y Android. Dice que el navegador puede borrarla por su cuenta (sin `persist()`, ADR 0018). La pregunta de "Guardar" suma "También puedes borrarla en Privacidad."
- **2026-12-03:** el #30 se parte en cuatro (#75 a #78). Este es el #75.
- **2026-12-03:** el borrado a mano va como una línea por navegador, con la ruta corta y un enlace a su ayuda oficial (opción B). En iPhone se dice que solo se puede borrar todo.

## Opciones para el borrado a mano
- **A. Pasos completos por navegador, en desplegables.** Descartada: los nombres de los menús quedan viejos pronto y Samsung no tiene fuente oficial para borrar un solo sitio.
- **B. Ruta corta y enlace a la ayuda oficial** (elegida). El enlace mantiene los pasos al día.
- **C. Solo enlaces.** Descartada: le pide más a la persona.

Investigación: `docs/investigacion/2026-12-03-borrar-datos-de-un-sitio.md`.

## Comportamiento

### Dónde está
- Una sección al final de la página, siempre, también con fotos cargadas. Va en el HTML prerenderizado: se lee sin JS y la ven los buscadores.
- Ancla `#privacidad` en `/` y `#privacy` en `/en/`.
- La línea con candado de la pantalla vacía enlaza ahí. *Decisión de Claude:* su texto sigue siendo "Todo ocurre en tu navegador." (spec de la pantalla vacía); la spec de la app decía otro, más viejo.
- En escritorio, "Privacidad" en la barra superior (spec visual). En el celular no, porque no cabe; ahí está la línea del candado.
- En la pregunta de "Guardar", al final del cuerpo: "También puedes borrarla en Privacidad.", con "Privacidad" como enlace a la sección.

### Textos
Español neutro con tuteo, e inglés. Título de la sección: "Privacidad" / "Privacy".

1. **Tus fotos no salen de tu equipo.** Contour quita el fondo en tu navegador. No subimos tus fotos, no las guardamos y no las vemos.
   **Your photos never leave your device.** Contour removes the background in your browser. We don't upload, keep or see your photos.
2. **Qué guarda tu navegador:**
   - si elegiste "Guardar", la calidad que descargaste, para no bajarla de nuevo, y la página, para usarla sin conexión;
   - tu tema, tu idioma, tu respuesta a "Guardar" y si ya te ofrecimos instalar Contour.

   Nada más. Tu navegador puede borrar la calidad por su cuenta si le falta espacio; entonces se descarga de nuevo.

   **What your browser keeps:** if you chose "Save", the quality you downloaded, so you don't download it again, and the page, so you can use it offline; your theme, your language, your answer to "Save" and whether we already offered to install Contour. Nothing else. Your browser may delete the quality on its own if it runs low on space; then it downloads again.
3. **Sin analytics ni cookies.** No medimos quién usa Contour. / **No analytics, no cookies.** We don't track who uses Contour.
4. **El PNG no lleva metadatos.** La ubicación y los datos de la cámara de tu foto no pasan al resultado. / **The PNG has no metadata.** Your photo's location and camera details don't carry over to the result.
5. **Lo que ve el hosting.** Cloudflare sirve la página. Si una petición al sitio falla, tu navegador puede avisarle a Cloudflare del error, sin tus fotos. / **What the host sees.** Cloudflare serves the page. If a request to the site fails, your browser may report the error to Cloudflare, without your photos. (ADR 0017.)
6. **Código abierto.** Contour es código abierto, con licencia MIT: [ver el código](https://github.com/clemgrass/contour). / **Open source.** Contour is open source, under the MIT license: [see the code](https://github.com/clemgrass/contour).
7. **Licencias de terceros:** [licencias.txt](/licencias.txt). / **Third-party licenses:** [licencias.txt](/licencias.txt).

*Cambio en la revisión final (decisión del usuario, 2026-12-04):* la calidad también va bajo "si elegiste Guardar". Sin "Guardar" no se guarda nada (ADR 0023); el texto aprobado decía que la calidad se guardaba siempre.

*Decisión de Claude:* la marca temporal de caída no se nombra todavía. La agrega el #77, junto con la marca; hoy no existe. *Resuelto en el #77 (2026-12-04):* la lista suma "mientras quitamos el fondo, la calidad en uso, para avisarte si la página se cierra; se borra al terminar;", antes de las preferencias (`docs/specs/2026-12-04-aviso-caida.md`).

### Cómo borrar lo guardado a mano
Título de la sección: "Cómo borrar lo guardado" / "How to delete what's stored". *Revisión final (aprobado por el usuario, 2026-12-04):* "Cómo borrarlo a mano" iba justo después de las licencias y el "lo" se leía como ellas.

Intro: "También puedes borrarlo a mano, con las cookies y datos del sitio de Contour en tu navegador:" / "You can also delete it yourself, with Contour's cookies and site data in your browser:". *Cambio del #76 (2026-12-04):* antes de la intro va la línea con el botón "Borrar" (`docs/specs/2026-12-04-boton-borrar.md`). La intro original era "Para borrarlo a mano, borra las cookies y datos del sitio de Contour en tu navegador:".

| Navegador | Ruta (es) | Ruta (en) | Enlace |
|---|---|---|---|
| Chrome (computador) | Configuración → Privacidad y seguridad → Cookies de terceros → Ver todos los datos y permisos de sitios | Settings → Privacy and security → Third-party cookies → See all site data and permissions | Google, answer 95647, Desktop |
| Edge | Configuración → Privacidad, búsqueda y servicios → Cookies → Ver todas las cookies y datos del sitio | Settings → Privacy, search, and services → Cookies → See all cookies and site data | Microsoft Support |
| Firefox | El escudo junto a la dirección → Limpiar cookies y datos del sitio | The shield next to the address → Clear cookies and site data | Mozilla Support |
| Safari (Mac) | Ajustes → Privacidad → Gestionar datos de sitios web | Settings → Privacy → Manage Website Data | Apple, sfri11471 |
| Safari (iPhone) | Ajustes → Apps → Safari → Avanzado → Datos de sitios web. Borra los de todos los sitios. | Settings → Apps → Safari → Advanced → Website Data. It deletes data for every site. | Apple, 105082 |
| Chrome (Android) | En Contour: Más → Controles del sitio → Cookies → Eliminar | In Contour: More → Site controls → Cookies → Delete | Google, answer 95647, Android |
| Samsung Internet | Ajustes → Datos de navegación personales → Eliminar datos de navegación. Borra los de todos los sitios. | Settings → Personal browsing data → Delete browsing data. It deletes data for every site. | Samsung, ANS10010562 (solo en inglés) |

- Las URL exactas están en la investigación. Cada idioma enlaza la versión de la ayuda en su idioma (`hl=es`, `/es-es/`, `/es/`) cuando existe.
- Después de la tabla: "Si instalaste Contour en la pantalla de inicio del iPhone, la app guarda lo suyo aparte de Safari." / "If you added Contour to your iPhone Home Screen, the app keeps its own data, separate from Safari." El botón "Borrar" del #76 dará la forma de borrarlo desde dentro de la app.
- Se muestra como lista, no como tabla: en el celular una tabla de 3 columnas no cabe.
- *Decisión de Claude (al planificar):* las rutas usan "→", no "›", y "Más" en vez de "⋮". Figtree va recortada (`scripts/font/chars.txt`) y "→" ya está en el recorte desde el #72; "›" y "⋮" pedirían regenerar la fuente.
- Los enlaces externos abren en otra pestaña (`target="_blank" rel="noopener noreferrer"`), con "(se abre en otra pestaña)" para lectores de pantalla. *Decisión de Claude:* salir en la misma pestaña perdería las fotos cargadas.

### `/licencias.txt`
- *Revisión final (decisión del usuario, 2026-12-04):* `_headers` lo sirve con `Content-Type: text/plain; charset=utf-8`. Sin charset y con `nosniff`, el navegador lo leía como windows-1252 y rompía los acentos.
- Es `THIRD_PARTY_LICENSES`, ya bilingüe y ya revisado por `check-licenses`. El build lo copia a `dist/licencias.txt`; no se versiona otra copia.
- Se sirve como `text/plain` por la extensión. Un solo archivo para los dos idiomas.
- *Revisión final:* entra en la lista del service worker sin conexión (#53), para que el enlace funcione también sin red. Son 356 KB.

### La barra del idioma
`LangHint` es `position: fixed` abajo y tapa el final de la página, que ahora es esta sección. Mientras está a la vista, la página deja abajo un espacio de su alto. Le pasaba también a la pregunta de "Guardar".

### Lo que no entra
- El tamaño real de lo guardado y el botón "Borrar" (#76).
- La marca de caída (#77).
- El diagnóstico y la pantalla de navegador no compatible (#78). Ya está: `docs/specs/2026-12-04-diagnostico.md`.

## Restricciones
- Nada sale del equipo (ADR 0007). Los enlaces a las ayudas son navegación que la persona elige, no recursos que la página carga. La CSP no cambia.
- JS y CSS iniciales ≤ 100 KB comprimidos (ADR 0011). La sección es HTML y CSS, casi sin JS.
- Sin paquetes nuevos.

## Antiobjetivos
- Prometer que borrar un sitio en Chrome, Edge o Safari quita todo lo guardado: no está documentado.
- Prometer en iPhone que se puede borrar un solo sitio.
- Nombrar algo guardado que hoy no existe, o callar algo que sí se guarda.
- Un enlace externo que se abra en la misma pestaña.

## Cómo se verifica
- **Node:** el HTML prerenderizado de `/` y `/en/` trae la sección con su ancla; los textos existen en los dos idiomas; cada enlace externo es `https` y lleva `noopener noreferrer`.
- **e2e (Playwright, escritorio y celular):**
  - la sección, en los dos idiomas;
  - la línea del candado lleva a la sección;
  - "Privacidad" en la barra solo en escritorio;
  - el enlace de la pregunta de "Guardar";
  - `/licencias.txt` responde con `text/plain` y trae las secciones del motor y los modelos;
  - con la barra del idioma a la vista, el final de la sección queda sobre ella al bajar hasta el final;
  - axe sin violaciones.
- **Capturas** en escritorio y celular (Claude in Chrome).
- **Pendiente para un equipo real** (preguntas abiertas): los nombres en español de Chrome en Android y si borrar un sitio vacía OPFS y la caché.

## Lo que queda a quien construya
- El diseño de la sección con los tokens (se revisa en la auditoría visual, #23).
- Si la sección es un componente o va en `App.svelte`.
- Cómo se copia `/licencias.txt` en el build.
