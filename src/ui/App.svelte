<script lang="ts">
  import { onMount } from 'svelte';
  import type { Background } from '../image';
  import type { Quality } from '../segmentation';
  import DropOverlay from './DropOverlay.svelte';
  import DropZone from './DropZone.svelte';
  import { PICKING_ENABLED } from './features';
  import { defaultQuality } from './quality';
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import PhotoView from './PhotoView.svelte';
  import QualityList from './QualityList.svelte';
  import { createSession } from './session.svelte';
  import TopBar from './TopBar.svelte';

  // El idioma llega como prop para que el HTML del prerender y el del
  // navegador coincidan (ADR 0020).
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));

  const session = createSession();
  let quality = $state<Quality>('normal');
  let recommended = $state<Quality>('normal');
  let returning = $state(false);

  // La regla del equipo se aplica una vez por carga de página (spec de la
  // app, "Calidad"). `onMount` no corre en el servidor.
  onMount(() => {
    const { deviceMemory } = navigator as Navigator & {
      deviceMemory?: number;
    };
    recommended = defaultQuality({
      deviceMemory,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
    });
    quality = recommended;
  });

  const add = (files: FileList) => session.add(files, quality);

  // Al volver a la pantalla vacía, el foco va a "Elegir fotos".
  // Aviso del navegador al salir con una foto en proceso o sin descargar
  // (spec de la app, "Salir de la página").
  function beforeunload(event: BeforeUnloadEvent) {
    if (!session.hasUnsaved) return;
    event.preventDefault();
    // Navegadores más antiguos (Safari) piden además `returnValue`.
    event.returnValue = '';
  }

  function clear() {
    session.clear();
    returning = true;
  }

  // Toda la página recibe lo que se suelta. Lo que no son archivos (texto,
  // enlaces) se ignora y nunca navega fuera de la página.
  // El aviso se muestra con un contador de entradas y salidas y, por si se
  // pierde una salida (el elemento bajo el cursor desaparece), se oculta
  // solo si pasan 800 ms sin `dragover`. El navegador lo dispara cada
  // 350 ms ± 200 ms mientras se arrastra encima.
  let dragging = $state(0);
  let dragTimer: ReturnType<typeof setTimeout> | undefined;
  const hasFiles = (event: DragEvent) =>
    event.dataTransfer?.types.includes('Files') ?? false;

  function endDrag() {
    clearTimeout(dragTimer);
    dragging = 0;
  }
  function keepDrag() {
    clearTimeout(dragTimer);
    dragTimer = setTimeout(endDrag, 800);
  }
  function dragenter(event: DragEvent) {
    if (!PICKING_ENABLED || !hasFiles(event)) return;
    dragging += 1;
    keepDrag();
  }
  function dragleave() {
    dragging = Math.max(0, dragging - 1);
    if (dragging === 0) endDrag();
  }
  function dragover(event: DragEvent) {
    if (!PICKING_ENABLED) return;
    event.preventDefault();
    if (dragging > 0) keepDrag();
  }
  function drop(event: DragEvent) {
    if (!PICKING_ENABLED) return;
    event.preventDefault();
    endDrag();
    const files = event.dataTransfer?.files;
    if (files?.length) add(files);
  }
</script>

<svelte:window
  onbeforeunload={beforeunload}
  ondragenter={dragenter}
  ondragleave={dragleave}
  ondragover={dragover}
  ondrop={drop}
/>

<div class="page">
  <TopBar {lang} />

  <main>
    {#if session.photo}
      <PhotoView
        {lang}
        photo={session.photo}
        preview={session.preview}
        result={session.result}
        onbackground={(next: Background) => session.setBackground(next)}
        ondownload={() => session.markDownloaded()}
        onclear={clear}
      />
    {:else}
      <header class="hero">
        <h1>{messages.heroTitle}</h1>
        <p>{messages.heroLead}</p>
      </header>

      <!-- Pantalla vacía (docs/specs/2026-11-29-pantalla-vacia.md). -->
      <div class="empty">
        <DropZone {lang} onfiles={add} focusOnMount={returning} />
        <QualityList {lang} {recommended} bind:selected={quality} />
        <p class="privacy">
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          {messages.privacyLine}
        </p>
      </div>
    {/if}
  </main>
</div>

<LangHint {lang} />

{#if dragging > 0}<DropOverlay {lang} />{/if}

<style>
  /* Spec visual, "Layout": mobile first, contenido de 1200 px como máximo. */
  .page {
    max-width: var(--content-max);
    margin: 0 auto;
  }

  .hero {
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-4) var(--gutter) var(--space-2);
    text-align: center;
  }

  /* "Display" en celular y "Display grande" desde 768 px. */
  h1 {
    margin-bottom: 10px;
    font-size: 30px;
    font-weight: 650;
    line-height: 1.08;
    letter-spacing: -0.025em;
    text-wrap: balance;
  }

  .hero p {
    color: var(--muted);
    font-size: 14.5px;
    text-wrap: balance;
  }

  .empty {
    display: grid;
    gap: var(--space-5);
    max-width: 640px;
    margin: var(--space-4) auto 0;
    /* Abajo deja lugar para el aviso de idioma, que va fijo (50 px más su
       margen): la línea de privacidad nunca queda tapada. */
    padding: 0 var(--gutter) calc(var(--space-12) + 56px);
  }

  .privacy {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 12.5px;
  }

  @media (min-width: 768px) {
    .hero {
      padding-top: var(--space-12);
    }

    h1 {
      margin-bottom: var(--space-3);
      font-size: 46px;
      line-height: 1.02;
      letter-spacing: -0.03em;
    }

    .hero p {
      font-size: 16px;
    }

    .empty {
      margin-top: var(--space-8);
    }
  }
</style>
