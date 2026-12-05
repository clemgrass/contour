<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Lang } from './i18n';

  // `focusOnMount`: App la pide al volver de la vista de la foto, para que el
  // foco con teclado siga en "Elegir fotos" y no en el principio de la página.
  let {
    lang,
    onfiles,
    onpick,
    focusOnMount = false,
    unsupported = false,
  }: {
    lang: Lang;
    onfiles: (files: FileList) => void;
    // Se abrió el selector, antes de elegir (52b).
    onpick?: () => void;
    focusOnMount?: boolean;
    // Al navegador le falta algo (#78): el aviso va en el mismo lugar.
    unsupported?: boolean;
  } = $props();
  const messages = $derived(t(lang));
  let input = $state<HTMLInputElement>();
  let button = $state<HTMLButtonElement>();

  onMount(() => {
    if (focusOnMount) button?.focus();
  });

  function chosen() {
    if (input?.files?.length) onfiles(input.files);
    // Así se puede volver a elegir la misma foto.
    if (input) input.value = '';
  }
</script>

<section class="drop">
  <span class="drop-ic">
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M12 15V4M7 9l5-5 5 5" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  </span>
  <!-- Los dos en la misma celda: el aviso de "no compatible" ocupa el lugar
  de "Elegir fotos" sin mover nada (ADR 0011). -->
  <div class="stack">
    <div class="pick" class:gone={unsupported} inert={unsupported}>
      <button
        bind:this={button}
        class="btn primary"
        type="button"
        onclick={() => {
          onpick?.();
          input?.click();
        }}
      >
        {messages.pickPhotos}
      </button>
      <!-- El tipo real se revisa por los bytes (ADR 0010): `accept` solo ordena
        el selector del sistema. -->
      <input
        bind:this={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        onchange={chosen}
      />
      <p class="drop-hint">{messages.dropHint}</p>
    </div>
    {#if unsupported}
      <p class="unsupported" role="alert">{messages.unsupportedBrowser}</p>
    {/if}
  </div>
</section>

<style>
  .drop {
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: var(--space-5) var(--space-4);
    border-radius: var(--r);
    background: var(--surface);
    text-align: center;
  }

  .drop-ic {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: var(--r-pill);
    background: var(--bg);
    color: var(--link);
  }

  .btn {
    min-height: 44px;
    padding: 11px 20px;
    border: 0;
    border-radius: var(--r-pill);
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
    transition:
      transform var(--dur-press) var(--ease-out),
      filter var(--dur-fast) var(--ease-out);
  }

  .primary {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .primary:hover:enabled {
    filter: brightness(1.08);
  }

  .primary:active:enabled {
    transform: scale(0.97);
  }

  .primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .stack {
    display: grid;
    justify-items: center;
  }

  .stack > * {
    grid-area: 1 / 1;
  }

  .pick {
    display: grid;
    justify-items: center;
    gap: 10px;
  }

  .gone {
    visibility: hidden;
  }

  .unsupported {
    align-self: center;
    max-width: 36ch;
    color: var(--fg);
    font-size: 14.5px;
    font-weight: 600;
  }

  .drop-hint {
    color: var(--muted);
    font-size: 13px;
  }

  @media (min-width: 768px) {
    .drop {
      padding: var(--space-8) var(--space-6);
    }
  }
</style>
