<script lang="ts">
  import { onMount } from 'svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import {
    batchBusy,
    browserEraseDeps,
    eraseStored,
    formatStored,
    readStored,
    type EraseDeps,
  } from './erase';
  import { t, type Lang } from './i18n';

  // "Guardado en este navegador" y "Borrar" (#76,
  // docs/specs/2026-12-04-boton-borrar.md). En el prerender la línea queda
  // vacía con su alto reservado: al llenarse no mueve la página. Sin JS no
  // aparece nada y quedan las rutas a mano.
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));

  type Phase = 'loading' | 'none' | 'some' | 'done' | 'failed';
  let phase = $state<Phase>('loading');
  let bytes = $state(0);
  // Otra pestaña tiene un lote en curso: no se puede borrar.
  let busy = $state(false);
  let erasing = $state(false);
  let confirming = $state(false);
  let line = $state<HTMLParagraphElement>();
  let button = $state<HTMLButtonElement>();
  let deps: EraseDeps | null = null;

  const text = $derived.by(() => {
    if (phase === 'none') return messages.storedNone;
    if (phase === 'done') return messages.storedDone;
    if (phase === 'failed') return messages.storedFailed;
    if (phase === 'some' && busy) return messages.storedBusy;
    if (phase === 'some') {
      return messages.storedLine.replace('{size}', formatStored(bytes, lang));
    }
    return '';
  });
  const showButton = $derived(phase === 'some' || phase === 'failed');

  async function refresh() {
    if (!deps) return;
    const [summary, held] = await Promise.all([
      readStored(deps),
      batchBusy(deps.locks).catch(() => false),
    ]);
    busy = held;
    bytes = summary.bytes;
    if (phase === 'loading' || phase === 'some' || phase === 'none') {
      phase = summary.stored ? 'some' : 'none';
    }
  }

  async function checkBusy() {
    if (deps) busy = await batchBusy(deps.locks).catch(() => false);
  }

  onMount(() => {
    deps = browserEraseDeps();
    void refresh();
    const visible = () => {
      if (document.visibilityState === 'visible') void checkBusy();
    };
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  });

  // Mientras el lote de otra pestaña tiene el bloqueo, se revisa cada 2 s.
  $effect(() => {
    if (!busy) return;
    const timer = setInterval(() => void checkBusy(), 2000);
    return () => clearInterval(timer);
  });

  function cancel() {
    confirming = false;
    button?.focus();
  }

  async function erase() {
    confirming = false;
    if (!deps) return;
    erasing = true;
    const result = await eraseStored(deps);
    erasing = false;
    // Lo que diga el bloqueo al tocar manda (spec, "Desactivado").
    if (result === 'busy') {
      busy = true;
      phase = 'some';
      button?.focus();
      return;
    }
    phase = result;
    // El botón desaparece o se queda: el foco va al resultado.
    if (result === 'done') line?.focus();
    else button?.focus();
  }
</script>

<div class="stored" data-testid="stored">
  <p bind:this={line} role="status" tabindex="-1">{text}</p>
  {#if showButton}
    <button
      bind:this={button}
      class="btn"
      type="button"
      disabled={busy || erasing}
      onclick={() => (confirming = true)}
    >
      {messages.storedErase}
    </button>
  {/if}
</div>

{#if confirming}
  <ConfirmDialog
    title={messages.eraseTitle}
    body={messages.eraseBody}
    yes={messages.storedErase}
    no={messages.cancel}
    onyes={() => void erase()}
    onno={cancel}
  />
{/if}

<style>
  /* El alto de un botón, reservado desde el prerender (CLS, ADR 0011). */
  .stored {
    display: flex;
    gap: var(--space-3);
    align-items: center;
    min-height: 44px;
  }

  p {
    flex: 1;
    color: var(--fg);
  }

  p:focus {
    outline: none;
  }

  .btn {
    flex: none;
    min-height: 44px;
    padding: 11px 20px;
    border: 0;
    border-radius: var(--r-pill);
    background: var(--surface-2);
    color: var(--fg);
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  .btn:disabled {
    cursor: not-allowed;
    opacity: 0.55;
  }
</style>
