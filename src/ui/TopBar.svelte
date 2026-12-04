<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t, type Lang } from './i18n';
  import { writePref } from './prefs';
  import { jumpTo } from './jump';
  import { privacyId } from './privacy';
  import { pagePath, type Page } from './seo';
  import ThemeToggle from './ThemeToggle.svelte';

  // `chip`: el chip "Calidad: …", solo con fotos cargadas. `page`: la página
  // donde está la barra (#80); el chip de idioma lleva a la misma página en
  // el otro idioma.
  let {
    lang,
    chip,
    page = 'home',
  }: { lang: Lang; chip?: Snippet; page?: Page } = $props();
  const other = $derived<Lang>(lang === 'es' ? 'en' : 'es');
</script>

{#snippet logo()}
  <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
    <circle
      cx="10"
      cy="10"
      r="8"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
    />
    <path d="M10 2a8 8 0 0 0 0 16z" fill="currentColor" />
  </svg>
  Contour
{/snippet}

<header class="bar">
  <!-- En el inicio, la marca no enlaza a sí misma; fuera, lleva al inicio. -->
  {#if page === 'home'}
    <span class="brand">{@render logo()}</span>
  {:else}
    <a class="brand" href={pagePath(lang)}>{@render logo()}</a>
  {/if}
  <span class="actions">
    {@render chip?.()}
    <!-- Solo en escritorio (spec visual); en el celular está el candado. -->
    {#if page === 'home'}
      <a
        class="nav"
        href="#{privacyId(lang)}"
        onclick={(event) => jumpTo(event, privacyId(lang))}
      >
        {t(lang).privacyTitle}
      </a>
    {/if}
    <!-- Un enlace a la otra versión, nunca una redirección (ADR 0019). -->
    <a
      class="chip"
      href={pagePath(other, page)}
      hreflang={other}
      lang={other}
      onclick={() => writePref('contour:lang', other)}
    >
      <!-- El nombre accesible empieza con el texto visible (WCAG 2.5.3). -->
      {t(other).langCode}<span class="sr-only">
        · {t(other).langSwitchLabel}
      </span>
    </a>
    <ThemeToggle label={t(lang).themeToggle} />
  </span>
</header>

<style>
  .bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    min-height: 56px;
    padding: var(--space-3) var(--gutter);
  }

  .brand {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fg);
    text-decoration: none;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .chip {
    position: relative;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-pill);
    color: var(--fg);
    font-size: 12px;
    font-weight: 500;
    text-decoration: none;
    transition:
      background-color var(--dur-fast) var(--ease-out),
      transform var(--dur-press) var(--ease-out);
  }

  /* Área táctil de 44 px sin agrandar el chip (spec visual, "Botones"). */
  .chip::after {
    content: '';
    position: absolute;
    inset: -10px -4px;
  }

  .chip:hover {
    background: var(--surface-2);
  }

  .chip:active {
    transform: scale(0.97);
  }

  .nav {
    display: none;
    color: var(--muted);
    font-size: 13px;
    font-weight: 500;
    text-decoration: none;
  }

  .nav:hover {
    color: var(--fg);
  }

  @media (min-width: 1024px) {
    .nav {
      display: inline;
    }
  }
</style>
