---
estado: aceptada
fecha: 2026-11-27
---
# 0006. Svelte 5 + Vite, sin SvelteKit

## Contexto
Es una sola página, sin rutas. El foco es el diseño y que el hilo principal de un celular barato procese poco JS antes de mostrar algo.

## Opciones
- **Svelte 5 + Vite.** Pro: runtime de pocos KB; transiciones y animaciones nativas. Contra: ecosistema menor que React.
- **Preact + Vite.** Pro: la API de React en unos 4 KB y un ecosistema enorme. Contra: las animaciones requieren librerías aparte.
- **React + Vite.** Pro: lo más estándar. Contra: unos 45 KB de runtime.
- **TypeScript sin framework.** Pro: lo mínimo. Contra: la cola del lote y el antes y el después se manejan a mano.
- **SvelteKit.** Contra: rutas y SSR que esta app no usa.

Los tamaños vienen de fuentes secundarias (no verificado en fuente primaria). Frente al modelo de ~100 MiB, la diferencia de peso es chica; lo que importa es el JS inicial.

## Decisión
Svelte 5 + Vite 8, sin SvelteKit, con TypeScript estricto.

## Consecuencias
- No está confirmado que las transiciones de Svelte 5 funcionen con una CSP de `style-src` estricta. Los tests de Playwright fallan ante cualquier violación de la CSP, así que se sabrá en el primer test (ADR 0010).

## Cómo se verifica
- El presupuesto de JS inicial de Lighthouse CI (ADR 0011).

## Fuentes (2026-11-27)
- https://vite.dev/blog/announcing-vite8-4
- https://vite.dev/blog/announcing-vite8
- https://tech-insider.org/solidjs-vs-react-vs-svelte-2026/ (fuente secundaria)
