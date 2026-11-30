<script lang="ts">
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import TopBar from './TopBar.svelte';

  // El idioma llega como prop para que el HTML del prerender y el del
  // navegador coincidan (ADR 0020). La pantalla vacía llega con el #35.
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

  p {
    color: var(--muted);
    font-size: 14.5px;
    text-wrap: balance;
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

    p {
      font-size: 16px;
    }
  }
</style>
