<script lang="ts">
  import { t, type Lang } from './i18n';
  import { aboutSeconds, QUALITIES, SECONDS, type Quality } from './quality';

  // La calidad elegida sube a App con `bind:selected`: es la que se usa al
  // procesar. La recomendada la calcula App una vez por carga de página, así
  // volver a esta pantalla no pisa lo que la persona eligió.
  // `compact`: siempre como lista, también en escritorio. Es la forma que
  // va dentro del diálogo de calidad.
  let {
    lang,
    recommended = 'normal',
    selected = $bindable('normal'),
    compact = false,
    measured = {},
  }: {
    lang: Lang;
    recommended?: Quality;
    selected?: Quality;
    compact?: boolean;
    // El tiempo de este equipo por calidad, en segundos: con medida, "unos
    // 6 s aquí"; sin ella, el de referencia (52b).
    measured?: Partial<Record<Quality, number>>;
  } = $props();
  const warnDetail = $derived(recommended === 'fast');
  const messages = $derived(t(lang));
  const uid = $props.id();

  const names = $derived<Record<Quality, string>>({
    fast: messages.fastName,
    normal: messages.normalName,
    detail: messages.detailName,
  });
  const descriptions = $derived<Record<Quality, string>>({
    fast: messages.fastDesc,
    normal: messages.normalDesc,
    detail: messages.detailDesc,
  });
</script>

<div class="q" class:compact>
  {#if !compact}
    <div class="q-label">
      <span id="{uid}-label">{messages.qualityLegend}</span>
      <span class="q-hint">{messages.qualityHint}</span>
    </div>
  {/if}
  <!-- En el diálogo, el título del diálogo nombra el grupo. -->
  <div
    class="q-list"
    role="radiogroup"
    aria-labelledby={compact ? undefined : `${uid}-label`}
    aria-label={compact ? messages.qualityLegend : undefined}
  >
    {#each QUALITIES as quality (quality)}
      <label class="q-opt">
        <input
          type="radio"
          name={uid}
          value={quality}
          bind:group={selected}
          aria-describedby={quality === 'detail' && warnDetail
            ? `${uid}-note`
            : undefined}
        />
        <span class="q-text">
          <span class="q-name">
            {names[quality]}
            <!-- En Rápido y Normal, siempre presente y visible solo en la
            recomendada: así su espacio está reservado y la lista no salta al
            cambiarla. Máximo detalle nunca es la recomendada. -->
            {#if quality !== 'detail'}
              <span class="tag" class:off={quality !== recommended}>
                {messages.qualityRecommended}
              </span>
            {/if}
          </span>
          <span class="q-desc">{descriptions[quality]}</span>
        </span>
        <span class="q-time">
          {measured[quality] === undefined
            ? aboutSeconds(SECONDS[quality], lang)
            : aboutSeconds(measured[quality], lang, true)}
        </span>
      </label>
    {/each}
  </div>
  <!-- Alto reservado: el aviso aparece sin mover la página (CLS). -->
  <!-- Sin aria-live: no cambia después de cargar. El radio de Máximo detalle
  lo lleva como descripción (spec de la app, "Calidad"). -->
  <!-- En el diálogo no hay salto que evitar: sin aviso, no hay nota. -->
  {#if !compact || warnDetail}
    <p class="q-note" id="{uid}-note">
      {#if warnDetail}{messages.qualityDetailWarning}{/if}
    </p>
  {/if}
</div>

<style>
  .q-label {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-3);
    margin: 0 4px var(--space-2);
    font-size: 13px;
    font-weight: 600;
  }

  .q-hint {
    color: var(--muted);
    font-size: 12px;
    font-weight: 400;
  }

  .q-list {
    overflow: hidden;
    border-radius: var(--r);
    background: var(--surface);
  }

  .q-opt {
    display: grid;
    grid-template-columns: 18px 1fr auto;
    gap: 10px;
    align-items: start;
    padding: 11px 14px;
    cursor: pointer;
    transition: background-color var(--dur-fast) var(--ease-out);
  }

  .q-opt + .q-opt {
    border-top: 1px solid var(--line);
  }

  /* Mezclado con --surface y no con transparente: en las tarjetas de
     escritorio, transparente deja ver el fondo de la página. Solo con un
     puntero que hace hover, para que no quede marcado tras un toque. */
  @media (hover: hover) {
    .q-opt:hover {
      background: color-mix(in srgb, var(--fg) 4%, var(--surface));
    }
  }

  /* El radio nativo, con el aspecto del tablero: el punto es una sombra
     interior, que sí se puede animar. */
  input {
    appearance: none;
    width: 18px;
    height: 18px;
    margin: 1px 0 0;
    border: 1.5px solid var(--control);
    border-radius: var(--r-pill);
    background: transparent;
    transition:
      border-color var(--dur-fast) var(--ease-out),
      box-shadow var(--dur-base) var(--ease-out);
  }

  input:checked {
    border-color: var(--accent);
    background: var(--accent);
    box-shadow: inset 0 0 0 4px var(--surface);
  }

  .q-name {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    font-weight: 600;
  }

  .tag {
    padding: 1px 7px;
    border-radius: var(--r-pill);
    background: color-mix(in srgb, var(--link) 12%, transparent);
    color: var(--link);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }

  .tag.off {
    visibility: hidden;
  }

  .q-desc {
    display: block;
    color: var(--muted);
    font-size: 13px;
  }

  .q-time {
    padding-top: 1px;
    color: var(--muted);
    font-size: 12.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .q-note {
    min-height: 2.8em;
    margin: var(--space-2) 4px 0;
    color: var(--muted);
    font-size: 12px;
    line-height: 1.4;
  }

  /* Escritorio: tres tarjetas lado a lado (spec visual, "Calidad"). En el
     diálogo (`compact`) sigue siendo una lista. `:where()` no suma
     especificidad: el `:hover` de arriba sigue ganando. */
  @media (min-width: 768px) {
    :where(.q:not(.compact)) .q-list {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      overflow: visible;
      background: none;
    }

    /* Las tarjetas se estiran al mismo alto y el tiempo queda abajo en las
       tres. */
    :where(.q:not(.compact)) .q-opt {
      position: relative;
      grid-template-columns: 18px 1fr;
      grid-template-rows: 1fr auto;
      border: 1.5px solid transparent;
      border-radius: var(--r);
      background: var(--surface);
      transition:
        border-color var(--dur-fast) var(--ease-out),
        background-color var(--dur-fast) var(--ease-out);
    }

    :where(.q:not(.compact)) .q-opt + .q-opt {
      border-top: 1.5px solid transparent;
    }

    :where(.q:not(.compact)) .q-opt:has(input:checked) {
      border-color: var(--accent);
    }

    :where(.q:not(.compact)) .q-time {
      grid-column: 2;
    }

    :where(.q:not(.compact)) .q-list {
      margin-top: 10px;
    }

    /* Insignia sobre el borde de la tarjeta: no ocupa lugar, así que no deja
       huecos en las otras ni mueve nada al cambiar de recomendada. */
    :where(.q:not(.compact)) .tag {
      position: absolute;
      top: -10px;
      left: 12px;
      background: var(--bg);
      box-shadow: inset 0 0 0 100px
        color-mix(in srgb, var(--link) 12%, transparent);
    }
  }
</style>
