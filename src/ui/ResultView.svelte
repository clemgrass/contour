<script lang="ts">
  import type { Background, Composed } from '../image';
  import Backgrounds from './Backgrounds.svelte';
  import { t, type Lang } from './i18n';
  import { onMount } from 'svelte';
  import { downloadBlob } from './download';
  import { resultFileName } from './result-name';
  import { browserDeps } from './save.svelte';
  import { saveOne } from './save-one';

  let {
    lang,
    name,
    before,
    result,
    background,
    composing,
    clearLabel,
    onbackground,
    ondownload,
    onredo,
    onclear,
  }: {
    lang: Lang;
    name: string;
    before: ImageBitmap | null;
    result: Composed | null;
    background: Background;
    composing: boolean;
    clearLabel: string;
    onbackground: (next: Background) => void;
    ondownload: () => void;
    // "Rehacer con…" (docs/specs/2026-12-02-cambiar-calidad.md).
    onredo: () => void;
    onclear: () => void;
  } = $props();
  const messages = $derived(t(lang));

  // Antes a la izquierda, después a la derecha, divididos donde está el
  // deslizador (spec visual, "Antes y después").
  let position = $state(50);

  let beforeCanvas = $state<HTMLCanvasElement>();
  let afterCanvas = $state<HTMLCanvasElement>();

  function draw(
    canvas: HTMLCanvasElement | undefined,
    bitmap: ImageBitmap | null,
  ) {
    if (!canvas || !bitmap || bitmap.width === 0) return;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    context?.clearRect(0, 0, bitmap.width, bitmap.height);
    context?.drawImage(bitmap, 0, 0);
  }
  $effect(() => draw(beforeCanvas, before));
  $effect(() => draw(afterCanvas, result?.preview ?? null));

  const backgroundId = $derived(
    background.kind === 'transparent' ? 'transparent' : background.color,
  );

  // En el celular, "Guardar PNG" abre el menú de compartir, igual que
  // "Guardar todo" (decisión del usuario, 2026-11-30). Se pregunta al montar:
  // esta vista nunca viene del prerender.
  let canShare = $state(false);
  onMount(() => {
    canShare = browserDeps.canShare();
  });
  let saving = $state(false);
  let shareFailed = $state(false);

  async function save() {
    if (!result || composing || saving) return;
    shareFailed = false;
    saving = true;
    // Lo que se guarda es este PNG: si el fondo cambia con el menú abierto,
    // el nuevo no queda como guardado.
    const sent = result;
    try {
      const outcome = await saveOne(
        sent.png,
        resultFileName(name, lang),
        browserDeps,
      );
      if (outcome === 'saved' && result === sent) ondownload();
      shareFailed = outcome === 'share-failed';
    } finally {
      saving = false;
    }
  }

  // Un enlace temporal sobre el Blob ya codificado; la URL se revoca después.
  function download() {
    if (!result || composing) return;
    shareFailed = false;
    downloadBlob(result.png, resultFileName(name, lang));
    ondownload();
  }
</script>

<div class="result">
  <!-- Con la proporción de la foto y como mucho el 70 % del alto de la
  ventana: el antes y el después nunca deja franjas a los lados. -->
  <div
    class="compare"
    style:aspect-ratio={before ? `${before.width} / ${before.height}` : null}
    style:width={before
      ? `min(100%, calc(70vh * ${before.width} / ${before.height}))`
      : null}
  >
    <canvas bind:this={beforeCanvas} class="layer" aria-hidden="true"></canvas>
    <div
      class="layer after"
      class:checker={background.kind === 'transparent'}
      data-background={backgroundId}
      style:clip-path="inset(0 0 0 {position}%)"
    >
      <canvas bind:this={afterCanvas} aria-hidden="true"></canvas>
    </div>
    <span class="tag left" aria-hidden="true">{messages.before}</span>
    <span class="tag right" aria-hidden="true">{messages.after}</span>
    <!-- El deslizador nativo cubre la foto: teclado, mouse y toque (ADR
    0012). Encima va el tirador, que solo se ve. -->
    <input
      class="range"
      type="range"
      min="0"
      max="100"
      aria-label={messages.compareLabel}
      bind:value={position}
    />
    <span class="divider" aria-hidden="true" style:left="{position}%">
      <span class="handle"></span>
    </span>
  </div>

  <Backgrounds {lang} value={background} onchange={onbackground} />

  <div class="actions">
    <button
      class="btn primary"
      type="button"
      disabled={!result || composing || saving}
      onclick={save}
    >
      {canShare ? messages.savePng : messages.download}
    </button>
    <button class="btn secondary" type="button" onclick={onredo}>
      {messages.redoWith}
    </button>
    <button class="btn secondary" type="button" onclick={onclear}>
      {clearLabel}
    </button>
  </div>
  {#if shareFailed}
    <div class="failed">
      <p role="alert">{messages.shareFailed}</p>
      <button class="btn secondary" type="button" onclick={download}>
        {messages.download}
      </button>
    </div>
  {/if}
</div>

<style>
  .failed {
    display: grid;
    justify-items: start;
    gap: var(--space-2);
  }

  .failed p {
    color: var(--danger);
    font-size: 13px;
    font-weight: 600;
  }

  .result {
    display: grid;
    gap: var(--space-4);
  }

  .compare {
    position: relative;
    justify-self: center;
    display: grid;
    overflow: hidden;
    border-radius: var(--r);
    background: var(--surface);
    touch-action: pan-y;
  }

  .layer {
    grid-area: 1 / 1;
  }

  canvas {
    display: block;
    width: 100%;
    height: 100%;
  }

  .after {
    position: relative;
  }

  /* El fondo transparente se ve como un damero de 14 px. */
  .checker {
    background: repeating-conic-gradient(
        var(--check-b) 0 25%,
        var(--check-a) 0 50%
      )
      0 0 / 28px 28px;
  }

  .tag {
    position: absolute;
    top: var(--space-3);
    padding: 2px 8px;
    border-radius: var(--r-pill);
    background: rgb(0 0 0 / 55%);
    color: #ffffff;
    font-size: 12px;
    font-weight: 600;
    pointer-events: none;
  }

  .left {
    left: var(--space-3);
  }

  .right {
    right: var(--space-3);
  }

  .range {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
  }

  .divider {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    background: #ffffff;
    transform: translateX(-1px);
    pointer-events: none;
  }

  .handle {
    position: absolute;
    top: 50%;
    left: 50%;
    width: 32px;
    height: 32px;
    border-radius: var(--r-pill);
    background: #ffffff;
    box-shadow: 0 2px 10px rgb(0 0 0 / 28%);
    transform: translate(-50%, -50%);
  }

  .range:focus-visible ~ .divider .handle {
    outline: 2px solid var(--link);
    outline-offset: 2px;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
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

  .btn:active:enabled {
    transform: scale(0.97);
  }

  .primary {
    background: var(--accent);
    color: var(--accent-fg);
  }

  .primary:disabled {
    opacity: 0.5;
    cursor: progress;
  }

  .secondary {
    background: var(--surface-2);
    color: var(--fg);
  }
</style>
