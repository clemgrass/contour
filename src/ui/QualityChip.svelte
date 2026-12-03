<script lang="ts">
  import type { Quality } from '../segmentation';
  import { t, type Lang } from './i18n';

  // El chip "Calidad: Normal" con fotos cargadas
  // (docs/specs/2026-12-02-cambiar-calidad.md). Va en la barra desde 768 px
  // (`place: 'bar'`) y arriba del contenido en el celular (`'content'`).
  // Cada uno se oculta en el ancho del otro.
  let {
    lang,
    quality,
    place,
    onopen,
  }: {
    lang: Lang;
    quality: Quality;
    place: 'bar' | 'content';
    onopen: () => void;
  } = $props();
  const messages = $derived(t(lang));
  const names = $derived<Record<Quality, string>>({
    fast: messages.fastName,
    normal: messages.normalName,
    detail: messages.detailName,
  });
</script>

<button
  class="chip {place}"
  type="button"
  aria-haspopup="dialog"
  onclick={onopen}
>
  {messages.qualityChip.replace('{quality}', names[quality])}
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2.4"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
</button>

<style>
  /* Como el chip de idioma de la barra (TopBar.svelte). */
  .chip {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border: 1px solid var(--line);
    border-radius: var(--r-pill);
    background: none;
    color: var(--fg);
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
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

  .bar {
    display: none;
  }

  @media (min-width: 768px) {
    .bar {
      display: inline-flex;
    }

    .content {
      display: none;
    }
  }
</style>
