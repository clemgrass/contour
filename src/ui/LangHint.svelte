<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Lang } from './i18n';
  import { suggestedLang } from './i18n/suggest';
  import { readPref, writePref } from './prefs';
  import { pagePath, type Page } from './seo';

  // `page`: sugiere la misma página en el otro idioma (#80).
  let { lang, page = 'home' }: { lang: Lang; page?: Page } = $props();

  // Se decide en el navegador, después de hidratar: el prerender es igual
  // para todos (ADR 0019 y 0020). `onMount` no corre en el servidor, donde
  // no existe `navigator`.
  let other = $state<Lang | null>(null);
  let hintHeight = $state(50);
  onMount(() => {
    other = suggestedLang(lang, navigator.languages, readPref('contour:lang'));
  });

  // Mientras se ve el aviso, lo enfocado con el teclado se desplaza hasta
  // quedar sobre él: `scroll-padding-bottom` en `html` con su alto
  // (auditoría visual, V2; WCAG 2.4.11). Va por el CSSOM, que la CSP permite.
  $effect(() => {
    if (!other) return;
    const root = document.documentElement;
    root.style.scrollPaddingBottom = `calc(${hintHeight}px + 2 * var(--gutter))`;
    return () => root.style.removeProperty('scroll-padding-bottom');
  });

  function close() {
    writePref('contour:lang', lang);
    other = null;
  }
</script>

<!-- Fijo abajo: aparecer no mueve el resto de la página (CLS). -->
{#if other}
  <aside
    class="hint"
    lang={other}
    aria-label={t(other).langHint}
    bind:offsetHeight={hintHeight}
  >
    <a
      href={pagePath(other, page)}
      hreflang={other}
      onclick={() => other && writePref('contour:lang', other)}
    >
      {t(other).langHint}
    </a>
    <button type="button" aria-label={t(other).langHintClose} onclick={close}>
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  </aside>
  <!-- Al final de la página, el alto del aviso medido (crece con el texto):
  lo último de la página queda sobre él (#75). Está debajo de
  todo, así que aparecer no mueve nada a la vista. `style:` va por el CSSOM,
  que la CSP permite. -->
  <div
    class="space"
    aria-hidden="true"
    style:height="calc({hintHeight}px + 2 * var(--gutter))"
  ></div>
{/if}

<style>
  .hint {
    position: fixed;
    right: var(--gutter);
    bottom: var(--gutter);
    left: var(--gutter);
    z-index: 10;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    max-width: 420px;
    margin: 0 auto;
    padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    font-size: 13px;
    animation: hint-in var(--dur-base) var(--ease-out);
  }

  /* Antes de medir: 50 px del aviso (botón de 32, padding de 8 + 8 y borde
     de 1 + 1), su margen de abajo y uno de separación. */
  .space {
    height: calc(50px + 2 * var(--gutter));
  }

  a {
    font-weight: 600;
    text-decoration: none;
  }

  a:hover {
    text-decoration: underline;
  }

  button {
    position: relative;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--muted);
    cursor: pointer;
    transition: background-color var(--dur-fast) var(--ease-out);
  }

  /* Área táctil de 44 px sin agrandar el botón (spec visual, "Botones"). */
  button::after {
    content: '';
    position: absolute;
    inset: -6px;
  }

  button:hover {
    background: var(--surface-2);
  }

  @keyframes hint-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }
</style>
