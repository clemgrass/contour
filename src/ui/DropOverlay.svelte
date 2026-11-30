<script lang="ts">
  import { t, type Lang } from './i18n';

  let { lang }: { lang: Lang } = $props();
</script>

<!-- Mientras algo se arrastra encima, toda la página es zona para soltar
(spec de la app, "Pantallas"). No intercepta el puntero, así no parpadea. -->
<div class="overlay" aria-hidden="true">
  <p>{t(lang).dropHere}</p>
</div>

<style>
  .overlay {
    position: fixed;
    inset: var(--space-3);
    z-index: 20;
    display: grid;
    place-items: center;
    border: 2px dashed var(--accent);
    border-radius: var(--r);
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    pointer-events: none;
    animation: appear var(--dur-fast) var(--ease-out);
  }

  p {
    color: var(--link);
    font-size: 20px;
    font-weight: 600;
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }
</style>
