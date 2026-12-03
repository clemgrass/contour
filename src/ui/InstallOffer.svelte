<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Lang } from './i18n';

  // "Agrega Contour a tu pantalla de inicio" (#72,
  // docs/specs/2026-12-03-instalar.md). Aparece una sola vez, después de
  // "Guardar", donde estaba esa pregunta y con su mismo aspecto. En Android
  // abre el diálogo del sistema; en iPhone ninguna página puede, así que
  // muestra los pasos.
  let {
    lang,
    kind,
    focusOnMount,
    oninstall,
    ondismiss,
  }: {
    lang: Lang;
    kind: 'android' | 'ios';
    focusOnMount: boolean;
    oninstall: () => void;
    ondismiss: () => void;
  } = $props();
  const messages = $derived(t(lang));
  const titleId = $props.id();
  let first = $state<HTMLButtonElement>();
  // Si aparece justo al tocar "Guardar", ese botón ya no existe: el foco viene
  // aquí en vez de perderse en el body. Si aparece después (Chrome manda el
  // evento cuando quiere), no mueve ni el foco ni la página.
  onMount(() => {
    if (!focusOnMount) return;
    const active = document.activeElement;
    if (active === null || active === document.body) first?.focus();
  });
</script>

<!-- Sin aria-live: la anuncia la región fija de App, porque una región que
se inserta ya llena no siempre se lee. -->
<section
  class="offer"
  aria-label={messages.installRegion}
  aria-describedby={titleId}
>
  <p class="title" id={titleId}>{messages.installTitle}</p>
  {#if kind === 'android'}
    <p class="body">{messages.installBody}</p>
    <div class="actions">
      <button
        class="btn primary"
        type="button"
        onclick={oninstall}
        bind:this={first}
      >
        {messages.installYes}
      </button>
      <button class="btn secondary" type="button" onclick={ondismiss}>
        {messages.installNo}
      </button>
    </div>
  {:else}
    <p class="body">{messages.installIosBody}</p>
    <div class="actions">
      <button
        class="btn secondary"
        type="button"
        onclick={ondismiss}
        bind:this={first}
      >
        {messages.installIosOk}
      </button>
    </div>
  {/if}
</section>

<style>
  .offer {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    font-size: 13px;
  }

  .title {
    font-size: 14px;
    font-weight: 600;
  }

  .body {
    color: var(--muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-1);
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
  .btn:active {
    transform: scale(0.97);
  }

  .primary {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .secondary {
    background: var(--surface-2);
    color: var(--fg);
  }
</style>
