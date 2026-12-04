<script lang="ts">
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import PrivacySection from './PrivacySection.svelte';
  import { pagePath } from './seo';
  import TopBar from './TopBar.svelte';

  // Privacidad en su propia página (#80,
  // docs/specs/2026-12-04-pagina-privacidad.md).
  let { lang }: { lang: Lang } = $props();
</script>

<div class="page">
  <TopBar {lang} page="privacy" />
  <main>
    <a class="back" href={pagePath(lang)}>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M19 12H5M11 18l-6-6 6-6" />
      </svg>
      {t(lang).privacyBack}
    </a>
    <PrivacySection {lang} />
  </main>
</div>
<LangHint {lang} page="privacy" />

<style>
  .page {
    max-width: var(--content-max);
    margin: 0 auto;
  }

  main {
    display: grid;
    gap: var(--space-6);
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-6) var(--gutter) var(--space-12);
  }

  .back {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    justify-self: start;
    color: var(--muted);
    font-size: 13px;
    font-weight: 500;
    text-decoration: none;
  }

  .back:hover {
    color: var(--fg);
  }

  /* Área táctil de 44 px sin agrandar el enlace (spec visual, "Botones"). */
  .back::after {
    content: '';
    position: absolute;
    inset: -13px -8px;
  }
</style>
