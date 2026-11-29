<script lang="ts">
  import { t, type Lang } from './i18n';

  // Provisorio: la interfaz llega con el issue 26. El idioma llega como prop
  // para que el HTML del prerender y el del navegador coincidan (ADR 0020).
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));
</script>

<main>
  <h1>{messages.heroTitle}</h1>
  <p>{messages.heroLead}</p>
</main>
