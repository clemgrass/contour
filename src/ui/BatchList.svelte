<script lang="ts">
  import AddPhotos from './AddPhotos.svelte';
  import { queuePosition, summary } from './batch';
  import type { BatchPhoto } from './batch.svelte';
  import BatchRow from './BatchRow.svelte';
  import { t, type Lang } from './i18n';

  // El lote: lista primero en el celular y columna derecha en escritorio
  // (docs/specs/2026-11-30-lote.md, "Pantallas").
  let {
    lang,
    items,
    selectedId,
    focusId = null,
    onselect,
    onfiles,
  }: {
    lang: Lang;
    items: BatchPhoto[];
    selectedId: number | null;
    focusId?: number | null;
    onselect: (id: number) => void;
    onfiles: (files: FileList) => void;
  } = $props();
  const messages = $derived(t(lang));
  const uid = $props.id();

  const counts = $derived(summary(items));
</script>

<aside class="batch" aria-labelledby="{uid}-title">
  <div class="head">
    <h2 id="{uid}-title">{messages.batchTitle}</h2>
    <span class="summary" aria-live="polite">
      {messages.batchSummary
        .replace('{done}', String(counts.done))
        .replace('{total}', String(counts.total))}
    </span>
  </div>

  <ul>
    {#each items as photo (photo.id)}
      <BatchRow
        {lang}
        {photo}
        position={queuePosition(items, photo.id)}
        current={photo.id === selectedId}
        focusOnMount={photo.id === focusId}
        onselect={() => onselect(photo.id)}
      />
    {/each}
  </ul>

  <AddPhotos {lang} {onfiles} />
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
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
    padding: 4px 6px 0;
  }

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

    h2 {
      font-size: 17px;
    }
  }
</style>
