<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import type { Background } from '../image';
  import AddPhotos from './AddPhotos.svelte';
  import Diagnosis from './Diagnosis.svelte';
  import type { BatchPhoto } from './batch.svelte';
  import { pausedStatus, photoErrorMessage, type PhotoError } from './errors';
  import ResultView from './ResultView.svelte';
  import { t, type Lang } from './i18n';
  import type { Step } from './photo-state';

  // `inBatch`: la foto es parte de un lote. Entonces "Empezar de nuevo" pasa
  // a ser "Quitar", y una foto en cola muestra su posición.
  // `onback`: en el celular, el enlace "Lote" vuelve a la lista.
  let {
    lang,
    photo,
    background,
    inBatch = false,
    position = null,
    autofocus = true,
    onbackground,
    ondownload,
    onremove,
    onretry,
    onredo,
    onredofast,
    pause = null,
    onback,
    onadd,
    onpick,
    notice,
    chip,
    diagnose,
  }: {
    lang: Lang;
    photo: BatchPhoto;
    background: Background;
    inBatch?: boolean;
    position?: number | null;
    autofocus?: boolean;
    onbackground: (next: Background) => void;
    ondownload: () => void;
    onremove: () => void;
    onretry: () => void;
    // "Rehacer con…": App abre el diálogo para esta foto.
    onredo: () => void;
    // "Rehacer con Rápido" tras quedarse sin memoria (#52).
    onredofast: () => void;
    // Por qué espera, si su calidad está en pausa (#52).
    pause?: PhotoError | null;
    onback?: () => void;
    // Con una sola foto: sumar más sin volver al inicio.
    onadd?: (files: FileList) => void;
    // Se abrió el selector: App prepara la calidad (52b).
    onpick?: () => void;
    // "¿Guardar la calidad?": App la manda solo a una vista (ADR 0023).
    notice?: Snippet;
    // El chip "Calidad: …" del celular.
    chip?: Snippet;
    // El texto de "Copiar diagnóstico" de esta foto (#78).
    diagnose?: () => string;
  } = $props();
  const messages = $derived(t(lang));
  // Los errores que se reintentan (docs/specs/2026-12-02-errores-motor.md).
  const RETRYABLE: readonly string[] = [
    'unexpected',
    'out-of-memory',
    'offline',
    'download-failed',
    'integrity-failed',
  ];

  // La vista previa reducida se dibuja en un canvas (spec de la app,
  // "Memoria": nunca el original completo).
  let canvas = $state<HTMLCanvasElement>();
  // Antes de la vista previa, el canvas toma el tamaño leído de la cabecera:
  // el marco ocupa su lugar desde el primer cuadro y la barra no salta
  // (auditoría visual, V1).
  $effect(() => {
    const preview = photo.preview;
    if (!canvas) return;
    if (preview && preview.width > 0) {
      canvas.width = preview.width;
      canvas.height = preview.height;
      canvas.getContext('2d')?.drawImage(preview, 0, 0);
    } else if (photo.size) {
      canvas.width = photo.size.width;
      canvas.height = photo.size.height;
    }
  });

  const percent = $derived(Math.round(photo.progress * 100));
  // Lectores de pantalla: cada 25 % y al terminar, no cada punto.
  const announced = $derived(Math.floor(percent / 25) * 25);
  const working = $derived(
    photo.status === 'opening' ||
      photo.status === 'processing' ||
      photo.status === 'waiting-model',
  );
  // Se está abriendo y todavía no hay marco: la barra y los pasos esperan,
  // para no saltar cuando llegue (auditoría visual, V1). Suele durar lo que
  // tarda en leerse la cabecera. "Cancelar" se ve igual: la lectura puede
  // tardar, por ejemplo con un archivo en la nube.
  const blank = $derived(
    !photo.preview && !photo.size && photo.status === 'opening',
  );
  const names = $derived({
    fast: messages.fastName,
    normal: messages.normalName,
    detail: messages.detailName,
  });

  // Al entrar a la vista, el foco va a su título: con teclado o lector de
  // pantalla se sigue desde aquí y no desde el principio de la página.
  let heading = $state<HTMLHeadingElement>();
  onMount(() => {
    if (autofocus) heading?.focus();
  });
  // Después de "Rehacer", el botón que tenía el foco desaparece: App lo
  // trae de vuelta al título de la foto (WCAG 2.4.3).
  export function focusHeading() {
    heading?.focus();
  }

  const megabytes = (bytes: number) => String(Math.round(bytes / 1_000_000));

  function label(step: Step): string {
    switch (step) {
      case 'download':
        // Los megas recién se conocen con el primer aviso de la descarga.
        if (!photo.download) {
          return messages.stepDownloadStart.replace(
            '{quality}',
            names[photo.quality],
          );
        }
        return messages.stepDownload
          .replace('{quality}', names[photo.quality])
          .replace('{loaded}', megabytes(photo.download.loaded))
          .replace('{total}', megabytes(photo.download.total));
      case 'prepare':
        return messages.stepPrepare;
      case 'segment':
        return messages.stepSegment.replace('{name}', photo.name);
      case 'ready':
        return messages.stepReady;
    }
  }

  function stepState(step: Step): 'done' | 'current' | 'pending' {
    const at = photo.steps.indexOf(photo.step);
    const index = photo.steps.indexOf(step);
    if (photo.status === 'done' || index < at) return 'done';
    return index === at ? 'current' : 'pending';
  }
</script>

<section class="view">
  <!-- "‹ Lote" a la izquierda y, en el celular, el chip de calidad a la
  derecha (docs/specs/2026-12-02-cambiar-calidad.md). -->
  <div class="top" class:alone={!onback}>
    {#if onback}
      <button class="back" type="button" onclick={onback}>
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
        {messages.batchTitle}
      </button>
    {/if}
    {@render chip?.()}
  </div>
  <h1 class="sr-only" tabindex="-1" bind:this={heading}>{photo.name}</h1>
  <!-- Sin vista previa (la foto no se pudo leer) no hay marco vacío. Lista,
  la reemplaza el antes y el después. -->
  {#if photo.status === 'done'}
    <ResultView
      {lang}
      name={photo.name}
      before={photo.preview}
      result={photo.result}
      {background}
      composing={photo.composing}
      clearLabel={inBatch ? messages.remove : messages.startOver}
      {onbackground}
      {ondownload}
      {onredo}
      onclear={onremove}
    />
  {:else if photo.preview || photo.size}
    <div class="frame" class:working>
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
      {#if working}<span class="sweep" aria-hidden="true"></span>{/if}
    </div>
  {/if}

  {#if photo.status === 'failed' && photo.error}
    <div class="error">
      <p role="alert">{photoErrorMessage(photo.error, messages)}</p>
      <div class="actions">
        <!-- Sin memoria y la foto no era Rápido: probar con Rápido (#52). -->
        {#if photo.error.kind === 'out-of-memory' && photo.quality !== 'fast'}
          <button class="btn secondary" type="button" onclick={onredofast}>
            {messages.redoFast}
          </button>
        {/if}
        {#if RETRYABLE.includes(photo.error.kind)}
          <button class="btn secondary" type="button" onclick={onretry}>
            {messages.retry}
          </button>
        {/if}
        <!-- Máscara vacía: probar otra calidad (ADR 0024). -->
        {#if photo.error.kind === 'no-subject'}
          <button class="btn secondary" type="button" onclick={onredo}>
            {messages.redoOther}
          </button>
        {/if}
        <!-- Con una sola foto se llama como en el resultado (V11). -->
        <button class="btn secondary" type="button" onclick={onremove}>
          {inBatch ? messages.remove : messages.startOver}
        </button>
      </div>
      <!-- Solo los errores sin explicación para la persona (#78). -->
      {#if diagnose && (photo.error.kind === 'unexpected' || photo.error.kind === 'integrity-failed')}
        <Diagnosis {lang} text={diagnose()} />
      {/if}
    </div>
  {:else if inBatch && photo.status === 'queued' && !photo.preview}
    <!-- En cola: todavía no se decodifica (docs/specs/2026-11-30-lote.md). -->
    <div class="waiting">
      <p>
        {pause
          ? pausedStatus(pause, messages)
          : position === null
            ? messages.statusQueued
            : messages.statusQueuedAt.replace('{n}', String(position))}
      </p>
      <button class="btn secondary" type="button" onclick={onremove}>
        {messages.remove}
      </button>
    </div>
  {:else if photo.status !== 'done'}
    {#if !blank}
      <div class="progress">
        <div
          class="bar"
          role="progressbar"
          aria-label={messages.progressLabel}
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={percent}
        >
          <span class="fill" style:transform="scaleX({photo.progress})"></span>
        </div>
        <span class="percent">{percent} %</span>
      </div>
      <p class="sr-only" aria-live="polite">
        {messages.progressAnnounce.replace('{percent}', String(announced))}
      </p>

      <ol class="steps">
        <!-- Mientras se abre todavía no hay pasos (52b). -->
        {#if photo.status === 'opening'}
          <li class="current">{messages.statusOpening}</li>
        {:else}
          {#each photo.steps as step (step)}
            <li class={stepState(step)}>{label(step)}</li>
          {/each}
        {/if}
      </ol>
    {/if}

    <button class="btn secondary" type="button" onclick={onremove}>
      {messages.cancel}
    </button>
  {/if}

  {#if onadd && !blank}
    <div class="add"><AddPhotos {lang} onfiles={onadd} {onpick} /></div>
  {/if}
  {@render notice?.()}
</section>

<style>
  .view {
    display: grid;
    gap: var(--space-4);
    /* En la grilla del lote ocupa su columna (V1). */
    width: 100%;
    max-width: 640px;
    margin: var(--space-4) auto 0;
    padding: 0 var(--gutter) var(--space-12);
  }

  .frame {
    position: relative;
    display: grid;
    place-items: center;
    overflow: hidden;
    padding: var(--space-3);
    border-radius: var(--r);
    background: var(--surface);
  }

  canvas {
    display: block;
    max-width: 100%;
    max-height: 60vh;
    border-radius: var(--r-md);
  }

  /* Barrido vertical sobre la foto que se procesa (spec visual,
     "Movimiento"). */
  .sweep {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to bottom,
      transparent 0%,
      color-mix(in srgb, var(--bg) 45%, transparent) 50%,
      transparent 100%
    );
    transform: translateY(-100%);
    animation: sweep 2.2s var(--ease-out) infinite;
  }

  @keyframes sweep {
    to {
      transform: translateY(100%);
    }
  }

  .progress {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }

  .bar {
    flex: 1;
    height: 6px;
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

  .percent {
    min-width: 4ch;
    color: var(--muted);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
    text-align: right;
  }

  .steps {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
    font-size: 13px;
  }

  .steps li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--muted);
    overflow-wrap: anywhere;
  }

  .steps li::before {
    content: '';
    flex: none;
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--control);
    border-radius: var(--r-pill);
  }

  .steps li.done {
    color: var(--fg);
  }

  .steps li.done::before {
    border-color: var(--ok);
    background: var(--ok);
  }

  .steps li.current {
    color: var(--fg);
    font-weight: 600;
  }

  .steps li.current::before {
    border-color: var(--accent);
    background: var(--accent);
    animation: pulse 1.2s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  .error {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
  }

  .error p {
    color: var(--danger);
    font-weight: 600;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  /* "Agregar fotos" más cerca del borde de la columna (V10). El botón
     fantasma tiene 20 px de padding: se corre hasta 4 px del borde de la
     pantalla, lo justo para que su anillo de foco no se corte. */
  .add {
    justify-self: start;
    margin-inline-start: calc(4px - var(--gutter));
  }

  .waiting {
    display: grid;
    justify-items: start;
    gap: var(--space-3);
    color: var(--muted);
  }

  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-3);
    min-height: 44px;
  }

  /* Sin "‹ Lote", el chip queda a la derecha, solo. */
  .top.alone {
    justify-content: flex-end;
  }

  /* Desde 768 px el chip va en la barra: sin "‹ Lote" la fila no ocupa
     lugar. */
  @media (min-width: 768px) {
    .top.alone {
      display: none;
    }
  }

  .back {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-height: 44px;
    padding: 0 8px 0 0;
    border: 0;
    background: transparent;
    color: var(--link);
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }

  .btn {
    justify-self: start;
  }
  @media (prefers-reduced-motion: reduce) {
    .sweep,
    .steps li.current::before {
      animation: none;
    }
  }
</style>
