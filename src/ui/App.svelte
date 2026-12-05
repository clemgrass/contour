<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { Background } from '../image';
  import { downloadBytes, type Quality } from '../segmentation';
  import { queuePosition } from './batch';
  import { createBatch, type BatchPhoto } from './batch.svelte';
  import BatchList from './BatchList.svelte';
  import DropOverlay from './DropOverlay.svelte';
  import DropZone from './DropZone.svelte';
  import { defaultQuality } from './quality';
  import { t, type Lang } from './i18n';
  import LangHint from './LangHint.svelte';
  import PhotoView from './PhotoView.svelte';
  import QualityChip from './QualityChip.svelte';
  import QualityDialog from './QualityDialog.svelte';
  import QualityList from './QualityList.svelte';
  import { createSaver } from './save.svelte';
  import { readSaveModel, writeSaveModel } from './save-model';
  import { syncOffline } from './offline/register';
  import {
    detectPlatform,
    installOffer,
    readInstallOffer,
    writeInstallOffer,
    type Platform,
    type Remembered,
  } from './install/offer';
  import { installPrompt } from './install/prompt';
  import InstallOffer from './InstallOffer.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
  import { crashAdvice, lighterQuality, readCrash } from './crash-mark';
  import { APP_COMMIT, diagnosis } from './diagnosis';
  import { missingFeatures } from './support';
  import SaveModelPrompt from './SaveModelPrompt.svelte';
  import StorageFullNote from './StorageFullNote.svelte';
  import TopBar from './TopBar.svelte';
  import { pagePath } from './seo';

  // El idioma llega como prop para que el HTML del prerender y el del
  // navegador coincidan (ADR 0020).
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));

  const batch = createBatch();
  const saver = createSaver(batch, () => lang);
  // Antes de `onMount` (y en el prerender) vale la regla sin datos del
  // equipo: así hidratar no cambia la lista.
  const initial = defaultQuality({ coarsePointer: false });
  let quality = $state<Quality>(initial);
  let recommended = $state<Quality>(initial);

  // "¿Guardar la calidad?" (ADR 0023): la respuesta se recuerda; la pregunta
  // aparece con la primera descarga y se queda hasta que la persona responde.
  let saveAnswer = $state<boolean | null>(null);
  let promptQuality = $state<Quality | null>(null);
  // La calidad que se usaba cuando la pestaña se cayó (#77).
  let crashed = $state<Quality | null>(null);
  // Al navegador le falta algo que Contour necesita (#78): se revisa al
  // montar, porque el prerender no lo sabe.
  let unsupported = $state(false);

  // Ofrecer instalar en el celular, una vez, después de "Guardar" (#72). En
  // el prerender vale `desktop`: el HTML nunca trae la oferta.
  let platform = $state<Platform>('desktop');
  let standalone = $state(false);
  let remembered = $state<Remembered>(null);
  let promptReady = $state(false);
  // Solo si la oferta aparece en respuesta al toque en "Guardar" toma el
  // foco; vale hasta que se pinta ese cambio (revisión final).
  let offerFocus = $state(false);
  const offer = $derived(
    installOffer({
      saveAnswer,
      platform,
      standalone,
      remembered,
      promptReady,
      storageFull: batch.storageFull,
    }),
  );
  function rememberOffer(value: 'dismissed' | 'installed') {
    remembered = value;
    writeInstallOffer(value);
  }
  async function install() {
    const outcome = (await installPrompt()?.prompt()) ?? 'unavailable';
    // Cerrar el diálogo del sistema cuenta como "Ahora no".
    if (outcome === 'accepted') rememberOffer('installed');
    else if (outcome === 'dismissed') rememberOffer('dismissed');
  }
  // Nombra la calidad que se está bajando; si ya no baja nada, la última.
  $effect(() => {
    const downloading = batch.downloadingQuality;
    if (saveAnswer === null && downloading) promptQuality = downloading;
  });
  // Otra pestaña respondió: esta no vuelve a preguntar y el motor lo sabe.
  function storageChanged(event: StorageEvent) {
    // Otra pestaña cerró la oferta de instalar o instaló: esta la oculta.
    if (event.key === 'contour:install-offer') {
      remembered = readInstallOffer();
      return;
    }
    if (event.key !== 'contour:save-model') return;
    saveAnswer = readSaveModel();
    void syncOffline(saveAnswer);
    if (event.newValue !== null) {
      batch.setSaveModel(saveAnswer);
      return;
    }
    forgetSaved();
  }
  // "Borrar" en la página de privacidad (#76): deja de guardar, borra lo que
  // tenía el motor y vuelve a preguntar con la próxima descarga.
  function forgetSaved() {
    batch.forgetStored();
    promptQuality = null;
  }
  function answerSave(keep: boolean) {
    saveAnswer = keep;
    writeSaveModel(keep);
    batch.setSaveModel(keep);
    // Sin conexión solo con "Guardar" (#53); no frena la interfaz.
    void syncOffline(keep);
    if (keep) {
      offerFocus = true;
      setTimeout(() => (offerFocus = false));
    }
  }
  // El diálogo de calidad (docs/specs/2026-12-02-cambiar-calidad.md): para
  // el lote, desde el chip, o para rehacer una foto.
  let dialog = $state<null | { kind: 'lote' } | { kind: 'redo'; id: number }>(
    null,
  );
  const redoPhoto = $derived.by(() => {
    const open = dialog;
    if (open?.kind !== 'redo') return undefined;
    return batch.items.find((photo) => photo.id === open.id);
  });
  // Si la foto que se iba a rehacer ya no está, el diálogo no sirve.
  $effect(() => {
    if (dialog?.kind === 'redo' && !redoPhoto) dialog = null;
  });
  // Lo que `PhotoView` exporta.
  let view = $state<{ focusHeading: () => void }>();
  // Se rehízo una foto: al cerrar el diálogo, el foco va a su título.
  let redone = false;
  function chooseQuality(next: Quality) {
    if (dialog?.kind === 'redo') {
      // En escritorio, la foto rehecha sigue a la vista aunque pase al
      // final de la cola. En el celular ya está elegida, o es la única.
      if (wide) batch.select(dialog.id);
      batch.redo(dialog.id, next);
      redone = true;
      return;
    }
    quality = next;
    batch.setQuality(next);
  }
  const openRedo = (id: number) => (dialog = { kind: 'redo', id });
  // "Rehacer con Rápido" tras quedarse sin memoria (#52): como elegir Rápido
  // en el diálogo de rehacer, sin abrirlo.
  async function redoFast(id: number) {
    if (wide) batch.select(id);
    batch.redo(id, 'fast');
    await tick();
    view?.focusHeading();
  }
  // La nota de "sin espacio" se cierra una vez por visita.
  let storageNoteClosed = $state(false);
  // El evento `close` llega en una tarea aparte, cuando la vista ya cambió.
  async function closeDialog() {
    dialog = null;
    if (!redone) return;
    redone = false;
    await tick();
    view?.focusHeading();
  }

  let returning = $state(false);
  // Desde 1024 px el lote es una columna al lado de la foto
  // (docs/specs/2026-11-30-lote.md, "Pantallas").
  let wide = $state(false);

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
    // La pestaña se cayó mientras procesaba (#77): se avisa una vez y la
    // calidad viene marcada con la siguiente más liviana.
    crashed = readCrash();
    if (crashed) quality = lighterQuality(crashed);
    unsupported = missingFeatures().length > 0;
    saveAnswer = readSaveModel();
    batch.setSaveModel(saveAnswer);
    void syncOffline(saveAnswer);

    platform = detectPlatform({
      userAgent: navigator.userAgent,
      maxTouchPoints: navigator.maxTouchPoints,
      coarsePointer: matchMedia('(pointer: coarse)').matches,
    });
    // `navigator.standalone` es de iOS; los demás usan `display-mode`.
    standalone =
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    remembered = readInstallOffer();
    const capture = installPrompt();
    const syncPrompt = () => {
      promptReady = capture?.ready ?? false;
      if (capture?.installed && remembered !== 'installed') {
        rememberOffer('installed');
      }
    };
    syncPrompt();
    const unsubscribe = capture?.subscribe(syncPrompt);

    const media = matchMedia('(min-width: 1024px)');
    wide = media.matches;
    const change = (event: MediaQueryListEvent) => (wide = event.matches);
    media.addEventListener('change', change);
    return () => {
      media.removeEventListener('change', change);
      unsubscribe?.();
    };
  });

  const count = $derived(batch.items.length);
  // La foto que se ve en grande. En escritorio, si la persona no eligió
  // ninguna, la primera. En el celular, ninguna: se ve la lista.
  const shown = $derived.by(() => {
    const { items } = batch;
    if (items.length <= 1) return items[0] ?? null;
    const selected = items.find((photo) => photo.id === batch.selectedId);
    return selected ?? (wide ? (items[0] ?? null) : null);
  });
  const showList = $derived(count > 1 && (wide || shown === null));

  // En el celular, abrir una foto agrega un paso al historial y "atrás"
  // vuelve a la lista (spec de la app, "Lote").
  // Cada paso lleva la carga de la página que lo creó: los ids vuelven a
  // empezar al recargar, y un paso viejo nunca abre otra foto.
  const KEY = 'contourPhoto';
  const LOAD = Math.random().toString(36).slice(2);
  function photoIn(state: unknown): number | null {
    const entry = (state as Record<string, unknown> | null)?.[KEY] as
      { id?: unknown; load?: unknown } | undefined;
    return entry?.load === LOAD && typeof entry.id === 'number'
      ? entry.id
      : null;
  }
  const pushPhoto = (id: number) =>
    history.pushState({ [KEY]: { id, load: LOAD } }, '');
  const openInHistory = () => photoIn(history.state) !== null;
  // La fila de la foto que estaba abierta recibe el foco al volver.
  let focusId = $state<number | null>(null);
  // Elegir en la columna no mueve el foco fuera de la lista.
  let focusView = $state(true);

  function open(id: number) {
    focusView = !wide;
    if (!wide) pushPhoto(id);
    batch.select(id);
  }

  function back() {
    focusId = shown?.id ?? null;
    if (openInHistory()) history.back();
    else batch.select(null);
  }

  function popstate(event: PopStateEvent) {
    const id = photoIn(event.state);
    const known = batch.items.some((photo) => photo.id === id);
    if (!known) focusId = shown?.id ?? null;
    batch.select(known ? id : null);
  }

  function add(files: FileList) {
    if (unsupported) return;
    const before = batch.items;
    batch.add(files, quality);
    focusView = true;
    // Si en el celular se miraba la única foto y llega otra, esa foto sigue
    // abierta y "atrás" lleva a la lista.
    const [first] = before;
    if (before.length === 1 && first && !wide && batch.selectedId === null) {
      pushPhoto(first.id);
      batch.select(first.id);
    }
  }

  function remove(id: number) {
    const wasOpen = shown?.id === id;
    batch.remove(id);
    // Al volver a la pantalla vacía, el foco va a "Elegir fotos".
    if (batch.items.length === 0) returning = true;
    // El paso del historial de esa foto ya no lleva a nada.
    if (wasOpen && openInHistory()) history.back();
  }

  // El aviso antes de salir a Privacidad con fotos cargadas (#80,
  // docs/specs/2026-12-04-pagina-privacidad.md). `leaveFrom`: el enlace
  // tocado, para seguirlo o devolverle el foco. `leaving`: la persona ya
  // confirmó, así que el aviso del navegador no se repite.
  let leaveFrom = $state<HTMLAnchorElement | null>(null);
  let leaving = false;

  function privacyClick(event: MouseEvent) {
    if (count === 0) return;
    // Con Ctrl, Cmd, Mayús o Alt el navegador abre otra pestaña o ventana,
    // o descarga: aquí no se pierde nada.
    if (
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    if (!(event.currentTarget instanceof HTMLAnchorElement)) return;
    event.preventDefault();
    leaveFrom = event.currentTarget;
  }

  function leave() {
    if (!leaveFrom) return;
    leaving = true;
    location.assign(leaveFrom.href);
  }

  function stay() {
    // Con la red lenta, "Quedarme" puede llegar después de "Salir": se
    // detiene la salida y vuelve el aviso del navegador.
    if (leaving) {
      window.stop();
      leaving = false;
    }
    // Si el enlace ya no está (otra pestaña respondió "Guardar"), el foco va
    // al título de la foto y no al principio de la página (WCAG 2.4.3).
    if (leaveFrom?.isConnected) leaveFrom.focus();
    else view?.focusHeading();
    leaveFrom = null;
  }

  // Al volver con "atrás", el navegador puede devolver la página tal como
  // quedó (bfcache): sin el aviso abierto y con el del navegador de nuevo.
  function pageshow(event: PageTransitionEvent) {
    if (!event.persisted) return;
    leaving = false;
    leaveFrom = null;
    // De vuelta del bfcache (Inicio → Privacidad → "Borrar" → Atrás), el
    // evento `storage` puede no haber llegado (revisión del #76).
    if (saveAnswer !== null && readSaveModel() === null) {
      saveAnswer = null;
      void syncOffline(null);
      forgetSaved();
    }
  }

  // Aviso del navegador al salir con fotos en cola, en proceso o sin
  // descargar (spec de la app, "Salir de la página").
  function beforeunload(event: BeforeUnloadEvent) {
    if (leaving || !batch.hasUnsaved) return;
    event.preventDefault();
    // Navegadores más antiguos (Safari) piden además `returnValue`.
    event.returnValue = '';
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
  // Preparar antes (52b): al abrir el selector o arrastrar archivos, la
  // calidad guardada empieza a prepararse.
  function warm() {
    if (!unsupported) batch.warmUp(quality);
  }

  // El texto de "Copiar diagnóstico" (#78): lo que sabe el lote de la foto y
  // lo que dice el navegador. Nunca la foto ni su nombre.
  function diagnosisOf(photo: BatchPhoto): string {
    const detail = batch.detailsOf(photo.id);
    const { deviceMemory } = navigator as Navigator & {
      deviceMemory?: number;
    };
    return diagnosis({
      commit: APP_COMMIT,
      userAgent: navigator.userAgent,
      isolated: crossOriginIsolated,
      threads: batch.engineThreads,
      hardwareConcurrency: navigator.hardwareConcurrency ?? null,
      deviceMemory: deviceMemory ?? null,
      quality: photo.quality,
      qualityState: batch.qualityState(photo.quality) ?? 'not loaded',
      error: photo.error?.kind ?? 'none',
      cause: detail?.cause ?? null,
      photo: {
        width: detail?.width ?? null,
        height: detail?.height ?? null,
        bytes: detail?.bytes ?? 0,
      },
      name: photo.name,
    });
  }
  function dragenter(event: DragEvent) {
    if (!hasFiles(event) || unsupported) return;
    warm();
    dragging += 1;
    keepDrag();
  }
  function dragleave() {
    dragging = Math.max(0, dragging - 1);
    if (dragging === 0) endDrag();
  }
  function dragover(event: DragEvent) {
    event.preventDefault();
    if (dragging > 0) keepDrag();
  }
  function drop(event: DragEvent) {
    event.preventDefault();
    endDrag();
    const files = event.dataTransfer?.files;
    if (files?.length) add(files);
  }
</script>

<svelte:window
  ononline={() => batch.reconnected()}
  onstorage={storageChanged}
  onbeforeunload={beforeunload}
  onpageshow={pageshow}
  onpopstate={popstate}
  ondragenter={dragenter}
  ondragleave={dragleave}
  ondragover={dragover}
  ondrop={drop}
/>

<!-- "¿Guardar la calidad?" (ADR 0023): va en la página, al final de lo que
se está mirando, para no tapar nada. -->
{#snippet saveNotice()}
  {#if promptQuality && saveAnswer === null}
    <SaveModelPrompt
      {lang}
      quality={promptQuality}
      bytes={downloadBytes(promptQuality)}
      onanswer={answerSave}
      onprivacy={privacyClick}
    />
  {:else if batch.storageFull && !storageNoteClosed}
    <!-- Sin espacio para guardar: una nota, una vez por visita (#52). -->
    <StorageFullNote {lang} ondismiss={() => (storageNoteClosed = true)} />
  {:else if offer !== 'none'}
    <!-- Instalar en el celular, una vez, después de "Guardar" (#72). -->
    <InstallOffer
      {lang}
      kind={offer}
      focusOnMount={offerFocus}
      oninstall={install}
      ondismiss={() => rememberOffer('dismissed')}
    />
  {/if}
{/snippet}

<!-- El chip "Calidad: …": en la barra desde 768 px y arriba del contenido en
el celular. Cada uno se oculta en el ancho del otro. -->
{#snippet barChip()}
  <QualityChip
    {lang}
    {quality}
    place="bar"
    onopen={() => (dialog = { kind: 'lote' })}
  />
{/snippet}
{#snippet contentChip()}
  <QualityChip
    {lang}
    {quality}
    place="content"
    onopen={() => (dialog = { kind: 'lote' })}
  />
{/snippet}

<div class="page">
  <TopBar
    {lang}
    chip={count > 0 ? barChip : undefined}
    onprivacy={privacyClick}
  />

  <main>
    {#if count > 0}
      <div class="work" class:columns={showList && wide}>
        {#if shown}
          {#key shown.id}
            <PhotoView
              bind:this={view}
              {lang}
              photo={shown}
              background={batch.background}
              inBatch={count > 1}
              position={queuePosition(batch.items, shown.id)}
              autofocus={focusView}
              onbackground={(next: Background) => batch.setBackground(next)}
              ondownload={() => shown && batch.markDownloaded(shown.id)}
              onremove={() => shown && remove(shown.id)}
              onretry={() => shown && batch.retry(shown.id)}
              onredo={() => shown && openRedo(shown.id)}
              onredofast={() => shown && redoFast(shown.id)}
              pause={batch.pauseOf(shown)}
              onback={count > 1 && !wide ? back : undefined}
              onadd={count === 1 ? add : undefined}
              onpick={warm}
              notice={saveNotice}
              chip={contentChip}
              diagnose={() => (shown ? diagnosisOf(shown) : '')}
            />
          {/key}
        {/if}
        {#if showList}
          <div class="list">
            <BatchList
              {lang}
              items={batch.items}
              selectedId={wide ? (shown?.id ?? null) : null}
              {focusId}
              standalone={!wide}
              {saver}
              onselect={open}
              onfiles={add}
              onpick={warm}
              chip={shown ? undefined : contentChip}
              pauseOf={(photo: BatchPhoto) => batch.pauseOf(photo)}
            />
            <!-- Sin foto abierta, la pregunta va después del lote, no dentro
            (auditoría visual, V7). Con foto abierta la muestra PhotoView. -->
            {#if !shown}<div class="notice">{@render saveNotice()}</div>{/if}
          </div>
        {/if}
      </div>
    {:else}
      <header class="hero">
        <h1>{messages.heroTitle}</h1>
        <p>{messages.heroLead}</p>
      </header>

      <!-- Pantalla vacía (docs/specs/2026-11-29-pantalla-vacia.md). -->
      <div class="empty">
        <DropZone
          {lang}
          {unsupported}
          onfiles={add}
          onpick={warm}
          focusOnMount={returning}
        />
        <!-- Sin soporte, la lista se oculta sin dejar su lugar: así nada se
        mueve (ADR 0011). -->
        <div class="quality" class:gone={unsupported} inert={unsupported}>
          <QualityList
            {lang}
            {recommended}
            measured={batch.measured}
            bind:selected={quality}
          />
        </div>
        <a
          class="privacy"
          href={pagePath(lang, 'privacy')}
          onclick={privacyClick}
        >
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
        </a>
      </div>
    {/if}
  </main>
</div>

{#if crashed}
  <ConfirmDialog
    title={messages.crashTitle}
    body={messages.crashBody
      .replace('{quality}', messages[`${crashed}Name`])
      .replace('{advice}', messages[crashAdvice(crashed)])}
    yes={messages.crashOk}
    onyes={() => (crashed = null)}
  />
{/if}

{#if leaveFrom}
  <ConfirmDialog
    title={messages.leaveTitle}
    body={messages.leaveBody}
    yes={messages.leaveYes}
    no={messages.leaveNo}
    onyes={leave}
    onno={stay}
  />
{/if}

<!-- Región viva fija para el aviso de espacio (#52) y la oferta de instalar
(#72): una región que se inserta ya llena, VoiceOver no siempre la lee. -->
<p class="sr-only" role="status">
  {batch.storageFull && !storageNoteClosed
    ? messages.storageFull
    : offer !== 'none'
      ? messages.installTitle
      : ''}
</p>

<LangHint {lang} />

{#if dragging > 0}<DropOverlay {lang} />{/if}

{#if dialog?.kind === 'lote' && count > 0}
  <QualityDialog
    {lang}
    {recommended}
    measured={batch.measured}
    current={quality}
    onchoose={chooseQuality}
    onclose={closeDialog}
  />
{:else if redoPhoto}
  <QualityDialog
    {lang}
    {recommended}
    measured={batch.measured}
    current={redoPhoto.quality}
    redoName={redoPhoto.name}
    onchoose={chooseQuality}
    onclose={closeDialog}
  />
{/if}

<style>
  /* Spec visual, "Layout": mobile first, contenido de 1200 px como máximo. */
  .page {
    max-width: var(--content-max);
    margin: 0 auto;
  }

  /* Contiene el margen de arriba de la foto: sin esto colapsa con el de
     `main`, y `main` baja 16 px al elegir una foto (auditoría visual, V1). */
  main {
    display: flow-root;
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

  .list {
    max-width: 640px;
    margin: var(--space-4) auto 0;
    padding: 0 var(--gutter) var(--space-8);
  }

  .notice:not(:empty) {
    margin-top: var(--space-4);
  }

  /* La lista de calidad sigue siendo hija de la grilla de .empty. */
  .quality {
    display: contents;
  }

  .gone {
    visibility: hidden;
  }

  .empty {
    display: grid;
    gap: var(--space-5);
    max-width: 640px;
    margin: var(--space-4) auto 0;
    /* El lugar para el aviso de idioma lo deja LangHint al final (#75). */
    padding: 0 var(--gutter) var(--space-8);
  }

  .privacy {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 6px;
    position: relative;
    justify-self: center;
    color: var(--muted);
    font-size: 12.5px;
    text-decoration: none;
  }

  /* Área táctil de 44 px sin agrandar la línea (spec visual, "Botones"). */
  .privacy::after {
    content: '';
    position: absolute;
    inset: -13px -8px;
  }

  .privacy:hover {
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 2px;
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

  /* Escritorio con lote: la foto a la izquierda y la columna de 260 px a la
     derecha (spec visual, "Layout"). */
  @media (min-width: 1024px) {
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 260px;
      gap: var(--space-4);
      align-items: start;
      padding: 0 var(--gutter);
    }

    .columns .list {
      max-width: none;
      margin: var(--space-4) 0 0;
      padding: 0 0 var(--space-12);
    }
  }
</style>
