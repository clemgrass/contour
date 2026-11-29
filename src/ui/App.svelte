<script lang="ts">
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import TopBar from './TopBar.svelte';

  // El idioma llega como prop para que el HTML del prerender y el del
  // navegador coincidan (ADR 0020). La pantalla vacía llega con el #35.
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));
</script>

<TopBar {lang} />

<main>
  <h1>{messages.heroTitle}</h1>
  <p>{messages.heroLead}</p>
</main>

<LangHint {lang} />
