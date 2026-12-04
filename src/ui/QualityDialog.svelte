<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Quality } from '../segmentation';
  import { t, type Lang } from './i18n';
  import QualityList from './QualityList.svelte';

  // Cambiar la calidad con fotos cargadas, o rehacer una foto
  // (docs/specs/2026-12-02-cambiar-calidad.md). Es un `<dialog>` modal: hoja
  // inferior en el celular y panel en escritorio. La elección se aplica con
  // el botón, no al marcar la opción: moverse con las flechas no reinicia
  // nada.
  // `redoName`: el diálogo es para rehacer esa foto, no para el lote.
  let {
    lang,
    recommended,
    current,
    redoName,
    onchoose,
    onclose,
    measured = {},
  }: {
    lang: Lang;
    recommended: Quality;
    // El tiempo de este equipo por calidad, en segundos (52b).
    measured?: Partial<Record<Quality, number>>;
    current: Quality;
    redoName?: string;
    onchoose: (quality: Quality) => void;
    onclose: () => void;
  } = $props();
  const messages = $derived(t(lang));
  const titleId = $props.id();
  const redo = $derived(redoName !== undefined);

  // Parte en la calidad actual; después la mueve la persona.
  let selected = $state<Quality>(untrack(() => current));
  let dialog = $state<HTMLDialogElement>();

  onMount(() => dialog?.showModal());

  function apply() {
    onchoose(selected);
    dialog?.close();
  }

  // Un clic en el fondo cae en el propio `<dialog>`: el panel lo cubre por
  // dentro.
  function backdrop(event: MouseEvent) {
    if (event.target === dialog) dialog.close();
  }
</script>

<!-- El teclado ya cierra con Esc: el clic en el fondo es solo para el
puntero. -->
<dialog
  bind:this={dialog}
  class:redo
  aria-labelledby={titleId}
  {onclose}
  onclick={backdrop}
>
  <div class="panel">
    <h2 id={titleId}>
      {redoName === undefined
        ? messages.qualityLegend
        : messages.redoTitle.replace('{name}', redoName)}
    </h2>
    <QualityList {lang} {recommended} {measured} bind:selected compact />
    <div class="actions">
      <button
        class="btn primary"
        type="button"
        disabled={selected === current}
        onclick={apply}
      >
        {redo ? messages.redo : messages.qualityApply}
      </button>
      <button
        class="btn secondary"
        type="button"
        onclick={() => dialog?.close()}
      >
        {messages.cancel}
      </button>
    </div>
  </div>
</dialog>

<style>
  /* Celular: hoja inferior, de todo el ancho y pegada abajo. */
  dialog {
    width: 100%;
    max-width: none;
    max-height: 85dvh;
    margin: auto 0 0;
    padding: 0;
    overflow: auto;
    /* El borde separa el panel del fondo en el tema oscuro, donde los dos
       son negros (#80). */
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: var(--r) var(--r) 0 0;
    background: var(--bg);
    color: var(--fg);
    overscroll-behavior: contain;
  }

  /* Entra con un desplazamiento corto, sin cambiar la opacidad: el texto
     tiene siempre su contraste. Con movimiento reducido, la duración es 0. */
  dialog[open] {
    animation: rise var(--dur-base) var(--ease-out);
  }

  @keyframes rise {
    from {
      transform: translateY(16px);
    }
  }

  dialog::backdrop {
    background: rgb(0 0 0 / 35%);
  }

  .panel {
    display: grid;
    gap: var(--space-3);
    padding: var(--space-5) var(--gutter)
      calc(var(--space-4) + env(safe-area-inset-bottom));
  }

  h2 {
    font-size: 17px;
    font-weight: 650;
    letter-spacing: -0.01em;
    overflow-wrap: anywhere;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .btn {
    min-height: 44px;
    padding: 11px 20px;
    border: 0;
    border-radius: var(--r-pill);
    font-size: 14.5px;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--dur-press) var(--ease-out);
  }

  .btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  .btn:disabled {
    cursor: default;
    opacity: 0.45;
  }

  .primary {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .secondary {
    background: var(--surface-2);
    color: var(--fg);
  }

  /* Escritorio: un panel de 360 px. El del lote va bajo el chip de la
     barra; el de rehacer, centrado, porque su botón no está en la barra. */
  @media (min-width: 768px) {
    /* El borde derecho del panel calza con el de la barra, que mide
       --content-max como máximo y va centrada. */
    dialog {
      width: 360px;
      margin: 0;
      inset: 56px
        max(
          var(--gutter),
          calc((100vw - var(--content-max)) / 2 + var(--gutter))
        )
        auto auto;
      border: 1px solid var(--line);
      border-radius: var(--r);
      box-shadow: 0 12px 40px rgb(0 0 0 / 18%);
    }

    dialog.redo {
      inset: 0;
      margin: auto;
    }

    .panel {
      padding: var(--space-4);
    }
  }
</style>
