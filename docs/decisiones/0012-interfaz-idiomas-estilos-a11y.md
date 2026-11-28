---
estado: aceptada
fecha: 2026-11-27
---
# 0012. Interfaz: idiomas, estilos y accesibilidad

## Contexto
La app es un regalo "para cualquiera" y reemplaza a una herramienta global. El diseño es el foco número uno y no debe verse genérico.

## Opciones
- **Idiomas:** español e inglés; o solo español (más simple, con menos alcance).
- **Traducción:** diccionario propio con tipos; o Paraglide JS (estándar de Svelte, conviene con muchos textos).
- **Estilos:** CSS propio con tokens; o Tailwind 4 (más rápido de escribir, aspecto conocido, otra herramienta).

## Decisión
- Español e inglés. Se detecta el idioma del navegador y hay un selector visible. Español neutro con tuteo, sin chilenismos.
- Diccionario propio con tipos (`es.ts`, `en.ts`, función `t()`). TypeScript falla si falta una clave.
- Meta WCAG 2.2 AA. Todo se usa con teclado. El deslizador del antes y el después es un `input type="range"` o un `role="slider"` con `aria-valuenow`. Foco visible, contraste medido y `prefers-reduced-motion` respetado.
- CSS propio con tokens en custom properties y estilos acotados de Svelte. Sin kit de componentes ni Tailwind.
- Tema claro y oscuro según el sistema, con selector.
- Mobile first. Fuentes de licencia abierta (OFL), alojadas en el sitio y recortadas a los caracteres usados.
- La primera tarea de diseño explora 2 o 3 direcciones visuales como maquetas. El usuario elige una y de ahí salen tokens, tipografía y paleta.

## Consecuencias
- Cada texto se mantiene en dos idiomas.

## Cómo se verifica
- axe en los tests de Playwright.
- Revisión manual con teclado y lector de pantalla en cada PR visual.
- TypeScript compara las claves de `es.ts` y `en.ts`.

## Fuentes (2026-11-27)
- https://www.w3.org/TR/WCAG22/
- https://www.w3.org/WAI/news/2026-09-10/wcag3/
- https://svelte.dev/docs/cli/paraglide
