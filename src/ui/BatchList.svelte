<script lang="ts">
  import type { Snippet } from 'svelte';
  import AddPhotos from './AddPhotos.svelte';
  import { queuePosition, summary } from './batch';
  import type { BatchPhoto } from './batch.svelte';
  import type { PhotoError } from './errors';
  import BatchRow from './BatchRow.svelte';
  import { t, type Lang } from './i18n';
  import type { Saver } from './save.svelte';

  // El lote: lista primero en el celular y columna derecha en escritorio
  // (docs/specs/2026-11-30-lote.md, "Pantallas").
  let {
    lang,
    items,
    selectedId,
    focusId = null,
    standalone = false,
    saver,
    onselect,
    onfiles,
    onpick,
    notice,
    chip,
    pauseOf = () => null,
  }: {
    lang: Lang;
    items: BatchPhoto[];
    selectedId: number | null;
    focusId?: number | null;
    // En el celular la lista es la pantalla: su título es el h1.
    standalone?: boolean;
    // "Guardar todo" (docs/specs/2026-11-30-guardar-todo.md).
    saver: Saver;
    onselect: (id: number) => void;
    onfiles: (files: FileList) => void;
    // Se abrió el selector: App prepara la calidad (52b).
    onpick?: () => void;
    // "¿Guardar la calidad?": App la manda solo a una vista (ADR 0023).
    notice?: Snippet;
    // El chip "Calidad: …" del celular, en la fila del título.
    chip?: Snippet;
    // Por qué espera cada foto en cola, si su calidad está en pausa (#52).
    pauseOf?: (photo: BatchPhoto) => PhotoError | null;
  } = $props();
  const messages = $derived(t(lang));
  const uid = $props.id();

  const counts = $derived(summary(items));
</script>

<aside class="batch" aria-labelledby="{uid}-title">
  <div class="head" class:with-chip={chip !== undefined}>
    <svelte:element this={standalone ? 'h1' : 'h2'} id="{uid}-title">
      {messages.batchTitle}
    </svelte:element>
    <span class="summary" aria-live="polite">
      {messages.batchSummary
        .replace('{done}', String(counts.done))
        .replace('{total}', String(counts.total))}
    </span>
    {#if chip}<span class="chip">{@render chip()}</span>{/if}
  </div>

  <ul>
    {#each items as photo (photo.id)}
      <BatchRow
        {lang}
        {photo}
        position={queuePosition(items, photo.id)}
        current={photo.id === selectedId}
        inNextSave={saver.nextIds.includes(photo.id)}
        focusOnMount={photo.id === focusId}
        pause={pauseOf(photo)}
        onselect={() => onselect(photo.id)}
      />
    {/each}
  </ul>

  <button
    class="btn save"
    type="button"
    disabled={!saver.enabled}
    onclick={() => void saver.save()}
  >
    {saver.label}
  </button>
  {#if saver.error === 'unexpected'}
    <div class="failed">
      <p role="alert">{messages.errorUnexpected}</p>
    </div>
  {:else if saver.error === 'share-failed'}
    <div class="failed">
      <p role="alert">{messages.shareFailed}</p>
      <button
        class="btn secondary"
        type="button"
        onclick={() => saver.downloadZip()}
      >
        {messages.downloadZip}
      </button>
    </div>
  {/if}
  <AddPhotos {lang} {onfiles} {onpick} />
  {@render notice?.()}
</aside>

<style>
  .batch {
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 10px;
    border-radius: var(--r);
    background: var(--surface);
  }

  .head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
    padding: 4px 6px 0;
  }

  /* El chip de calidad del celular: a la derecha del título. Si no cabe en
     la fila, baja sin mover el título. */
  .head.with-chip {
    justify-content: flex-start;
  }

  /* Desde 768 px el chip va en la barra: su lugar aquí desaparece y el
     resumen vuelve a la derecha. */
  @media (min-width: 768px) {
    .head.with-chip {
      justify-content: space-between;
    }

    .chip {
      display: none;
    }
  }

  .chip {
    margin-left: auto;
    align-self: center;
  }

  h1,
  h2 {
    font-size: 22px;
    font-weight: 650;
    letter-spacing: -0.02em;
  }

  .summary {
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
  }

  .btn {
    min-height: 44px;
    padding: 11px 20px;
    border: 0;
    border-radius: var(--r-pill);
    font: inherit;
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .btn:active {
    transform: scale(0.97);
  }

  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }

  /* En el celular, el botón principal de la lista. */
  .save {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .secondary {
    background: var(--surface-2);
    color: var(--fg);
  }

  .failed {
    display: grid;
    gap: var(--space-2);
    padding: 0 6px;
  }

  .failed p {
    color: var(--danger);
    font-size: 13px;
    font-weight: 600;
  }

  @media (prefers-reduced-motion: reduce) {
    .btn {
      transition: none;
    }
  }

  ul {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  @media (min-width: 1024px) {
    .batch {
      padding: 14px;
    }

    h1,
    h2 {
      font-size: 17px;
    }

    /* En la columna de escritorio, secundario (spec visual). */
    .save {
      background: var(--surface-2);
      color: var(--fg);
    }
  }
</style>
