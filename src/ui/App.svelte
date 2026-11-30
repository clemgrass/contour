<script lang="ts">
  import DropZone from './DropZone.svelte';
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import QualityList from './QualityList.svelte';
  import TopBar from './TopBar.svelte';

  // El idioma llega como prop para que el HTML del prerender y el del
  // navegador coincidan (ADR 0020).
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));
</script>

<div class="page">
  <TopBar {lang} />

  <main>
    <header class="hero">
      <h1>{messages.heroTitle}</h1>
      <p>{messages.heroLead}</p>
    </header>

    <!-- Pantalla vacía (docs/specs/2026-11-29-pantalla-vacia.md). -->
    <div class="empty">
      <DropZone {lang} />
      <QualityList {lang} />
      <p class="privacy">
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        {messages.privacyLine}
      </p>
    </div>
  </main>
</div>

<LangHint {lang} />

<style>
  /* Spec visual, "Layout": mobile first, contenido de 1200 px como máximo. */
  .page {
    max-width: var(--content-max);
    margin: 0 auto;
  }

  .hero {
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-4) var(--gutter) var(--space-2);
    text-align: center;
  }

  /* "Display" en celular y "Display grande" desde 768 px. */
  h1 {
    margin-bottom: 10px;
    font-size: 30px;
    font-weight: 650;
    line-height: 1.08;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }

  .hero p {
    color: var(--muted);
    font-size: 14.5px;
    text-wrap: balance;
  }

  .empty {
    display: grid;
    gap: var(--space-5);
    max-width: 640px;
    margin: var(--space-4) auto 0;
    /* Abajo deja lugar para el aviso de idioma, que va fijo (50 px más su
       margen): la línea de privacidad nunca queda tapada. */
    padding: 0 var(--gutter) calc(var(--space-12) + 56px);
  }

  .privacy {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12.5px;
  }

  @media (min-width: 768px) {
    .hero {
      padding-top: var(--space-12);
    }

    h1 {
      margin-bottom: var(--space-3);
      font-size: 46px;
      line-height: 1.02;
      letter-spacing: -0.03em;
    }

    .hero p {
      font-size: 16px;
    }

    .empty {
      margin-top: var(--space-8);
    }
  }
</style>
