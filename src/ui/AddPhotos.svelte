<script lang="ts">
  import { t, type Lang } from './i18n';

  // "Agregar fotos": en la lista del lote y en la vista de una sola foto,
  // donde en el celular no hay otra forma de sumar más. `onpick`: se abrió el
  // selector, antes de elegir (52b).
  let {
    lang,
    onfiles,
    onpick,
  }: {
    lang: Lang;
    onfiles: (files: FileList) => void;
    onpick?: () => void;
  } = $props();
  const messages = $derived(t(lang));
  let input = $state<HTMLInputElement>();

  function chosen() {
    if (input?.files?.length) onfiles(input.files);
    // Así se puede volver a elegir la misma foto.
    if (input) input.value = '';
  }
</script>

<button
  class="btn ghost"
  type="button"
  onclick={() => {
    onpick?.();
    input?.click();
  }}
>
  {messages.addPhotos}
</button>
<!-- El tipo real se revisa por los bytes (ADR 0010): `accept` solo ordena el
selector del sistema. -->
<input
  bind:this={input}
  type="file"
  accept="image/jpeg,image/png,image/webp"
  multiple
  hidden
  onchange={chosen}
/>

<style>
  .btn {
    min-height: 44px;
    padding: 11px 20px;
    border: 0;
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--link);
    font: inherit;
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .btn:active {
    transform: scale(0.97);
  }

  @media (prefers-reduced-motion: reduce) {
    .btn {
      transition: none;
    }
  }
</style>
