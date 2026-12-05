<script lang="ts">
  import { onMount } from 'svelte';
  import type { BatchPhoto } from './batch.svelte';
  import { pausedStatus, photoErrorShort, type PhotoError } from './errors';
  import { t, type Lang } from './i18n';

  // Fila del lote (spec visual, "Fila del lote"): miniatura de 40 px, nombre,
  // estado y, a la derecha, el visto, la posición en la cola o el error.
  let {
    lang,
    photo,
    position,
    current,
    inNextSave = false,
    focusOnMount = false,
    pause = null,
    onselect,
  }: {
    lang: Lang;
    photo: BatchPhoto;
    position: number | null;
    current: boolean;
    // La foto entra en el próximo "Guardar…": se ve seleccionada.
    inNextSave?: boolean;
    focusOnMount?: boolean;
    // Por qué espera, si su calidad está en pausa (#52).
    pause?: PhotoError | null;
    onselect: () => void;
  } = $props();
  const messages = $derived(t(lang));

  let button = $state<HTMLButtonElement>();
  onMount(() => {
    if (focusOnMount) button?.focus();
  });

  // La miniatura sale de la vista previa reducida: nunca del original.
  let canvas = $state<HTMLCanvasElement>();
  $effect(() => {
    const thumb = photo.thumb;
    if (!canvas || !thumb || thumb.width === 0) return;
    canvas.width = thumb.width;
    canvas.height = thumb.height;
    canvas.getContext('2d')?.drawImage(thumb, 0, 0);
  });

  const busy = $derived(
    photo.status === 'opening' ||
      photo.status === 'processing' ||
      photo.status === 'waiting-model',
  );

  const status = $derived.by(() => {
    switch (photo.status) {
      case 'queued':
        return pause ? pausedStatus(pause, messages) : messages.statusQueued;
      case 'opening':
        return messages.statusOpening;
      case 'waiting-model':
        return messages.statusWaiting;
      case 'processing':
        return messages.statusProcessing;
      case 'done':
        return photo.downloaded ? messages.statusSaved : messages.statusDone;
      case 'failed':
        return photo.error
          ? photoErrorShort(photo.error, messages)
          : messages.errorUnexpected;
    }
  });
</script>

<li>
  <button
    bind:this={button}
    class="row"
    class:failed={photo.status === 'failed'}
    class:next={inNextSave}
    type="button"
    aria-current={current ? 'true' : undefined}
    onclick={onselect}
  >
    <span class="thumb" class:scan={busy}>
      {#if photo.thumb}
        <canvas bind:this={canvas} aria-hidden="true"></canvas>
      {:else}
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="10" r="1.6" />
          <path d="M21 16l-5-5-8 8" />
        </svg>
      {/if}
    </span>
    <span class="text">
      <span class="name">{photo.name}</span>
      <span class="status">{status}</span>
      {#if inNextSave}
        <span class="sr-only">{messages.inNextSave}</span>
      {/if}
      {#if photo.status === 'processing'}
        <span class="mbar" aria-hidden="true">
          <span class="fill" style:transform="scaleX({photo.progress})"></span>
        </span>
      {/if}
    </span>
    <span class="end">
      {#if photo.status === 'done'}
        <svg
          class="ok"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      {:else if photo.status === 'failed'}
        <svg
          class="danger"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5v5.5M12 16.5v.01" />
        </svg>
      {:else if position !== null}
        <span class="pos">{position}</span>
      {/if}
    </span>
  </button>
</li>

<style>
  li {
    display: block;
  }

  .row {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) auto;
    gap: 10px;
    align-items: center;
    width: 100%;
    padding: 6px;
    border: 0;
    border-radius: var(--r-md);
    background: transparent;
    color: var(--fg);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background-color var(--dur-base) var(--ease-out);
  }

  .row:hover {
    background: color-mix(in srgb, var(--fg) 4%, transparent);
  }

  .row[aria-current='true'] {
    background: var(--bg);
  }

  /* En el próximo guardado: el mismo borde de lo elegido que usa la
     tarjeta de calidad (spec visual, "Selección"). Sin tinte: así la fila
     abierta sigue destacando con --bg (V6). */
  .row.next {
    box-shadow: inset 0 0 0 1.5px var(--accent);
  }

  .thumb {
    position: relative;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    overflow: hidden;
    border-radius: var(--r-sm);
    background: var(--surface-2);
    color: var(--muted);
  }

  canvas {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* Brillo horizontal sobre la miniatura en proceso (spec visual,
     "Movimiento"). */
  .scan::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      transparent,
      color-mix(in srgb, var(--bg) 55%, transparent),
      transparent
    );
    transform: translateX(-100%);
    animation: scan 1.6s ease-in-out infinite;
  }

  @keyframes scan {
    to {
      transform: translateX(100%);
    }
  }

  .text {
    position: relative;
    display: grid;
    min-width: 0;
  }

  .name {
    overflow: hidden;
    font-size: 13px;
    font-weight: 500;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status {
    overflow: hidden;
    color: var(--muted);
    font-size: 12px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .failed .status {
    color: var(--danger);
  }

  /* Bajo el estado, sin ocupar alto: aparecer y desaparecer no cambia el
     alto de la fila ni empuja las de abajo (V18). */
  .mbar {
    position: absolute;
    top: calc(100% + 2px);
    right: 0;
    left: 0;
    height: 3px;
    overflow: hidden;
    border-radius: var(--r-pill);
    background: var(--surface-2);
  }

  .fill {
    display: block;
    height: 100%;
    background: var(--accent);
    transform-origin: left;
    transition: transform var(--dur-base) var(--ease-out);
  }

  .ok {
    color: var(--ok);
  }

  .danger {
    color: var(--danger);
  }

  .pos {
    display: block;
    width: 18px;
    color: var(--muted);
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  @media (prefers-reduced-motion: reduce) {
    .scan::after {
      animation: none;
    }

    .row,
    .fill {
      transition: none;
    }
  }
</style>
