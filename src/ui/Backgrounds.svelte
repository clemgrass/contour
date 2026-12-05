<script lang="ts">
  import type { Background } from '../image';
  import { t, type Lang } from './i18n';

  let {
    lang,
    value,
    onchange,
  }: { lang: Lang; value: Background; onchange: (next: Background) => void } =
    $props();
  const messages = $derived(t(lang));
  // Únicos por instancia: dos grupos de fondo nunca comparten nombre.
  const uid = $props.id();

  // Muestras de la spec de la app ("Fondo"). El blanco es #FFFFFF exacto.
  const presets = $derived([
    { id: 'transparent', label: messages.bgTransparent },
    { id: '#ffffff', label: messages.bgWhite },
    { id: '#000000', label: messages.bgBlack },
    { id: '#f5f5f7', label: messages.bgLight },
  ]);

  // El color que la persona eligió en el selector del sistema. Recién
  // entonces aparece como una muestra más: recorrer las muestras con las
  // flechas nunca abre el selector ni aplica un color que nadie eligió.
  let custom = $state<string | null>(null);
  let picker = $state<HTMLInputElement>();

  const current = $derived(
    value.kind === 'transparent' ? 'transparent' : value.color,
  );

  function pick(id: string) {
    onchange(
      id === 'transparent'
        ? { kind: 'transparent' }
        : { kind: 'color', color: id },
    );
  }

  function openPicker() {
    if (!picker) return;
    try {
      picker.showPicker();
    } catch {
      picker.click();
    }
  }

  // `change` llega al cerrar el selector, no en cada paso del arrastre.
  function chosen() {
    if (!picker) return;
    custom = picker.value;
    pick(custom);
  }
</script>

<div class="swatches">
  <div class="group" role="radiogroup" aria-labelledby="{uid}-label">
    <span id="{uid}-label" class="legend">
      {messages.backgroundLegend}
    </span>
    {#each presets as preset (preset.id)}
      <label class="swatch" title={preset.label}>
        <input
          type="radio"
          name="{uid}-background"
          value={preset.id}
          checked={current === preset.id}
          onchange={() => pick(preset.id)}
        />
        <span
          class="dot"
          class:checker={preset.id === 'transparent'}
          style:background-color={preset.id === 'transparent'
            ? null
            : preset.id}
        ></span>
        <span class="sr-only">{preset.label}</span>
      </label>
    {/each}
    {#if custom}
      <label class="swatch" title="{messages.bgCustom}: {custom}">
        <input
          type="radio"
          name="{uid}-background"
          value={custom}
          checked={current === custom}
          onchange={() => custom && pick(custom)}
        />
        <span class="dot" style:background-color={custom}></span>
        <span class="sr-only">{messages.bgCustom}: {custom}</span>
      </label>
    {/if}
  </div>
  <!-- "Otro color" abre el selector del sistema (spec visual, "Layout"). -->
  <button class="swatch more" type="button" onclick={openPicker}>
    <span class="dot rainbow"></span>
    <span class="sr-only">{messages.bgCustom}</span>
  </button>
  <input
    bind:this={picker}
    class="picker"
    type="color"
    tabindex="-1"
    aria-hidden="true"
    value={custom ?? '#0a66d8'}
    onchange={chosen}
  />
</div>

<style>
  .swatches {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
  }

  .legend {
    margin-right: var(--space-1);
    font-size: 13px;
    font-weight: 600;
  }

  .swatch {
    position: relative;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }

  /* El radio cubre el área táctil de 44 px; la muestra se ve de 28 px. */
  .swatch input {
    position: absolute;
    inset: 0;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  /* Solo se ve: el clic lo recibe el radio o el botón. */
  .dot {
    pointer-events: none;
    width: 28px;
    height: 28px;
    border: 1px solid var(--control);
    border-radius: var(--r-pill);
    transition:
      box-shadow var(--dur-fast) var(--ease-out),
      transform var(--dur-press) var(--ease-out);
  }

  .swatch:active .dot {
    transform: scale(0.92);
  }

  .swatch input:checked + .dot {
    box-shadow:
      0 0 0 2px var(--bg),
      0 0 0 4px var(--link);
  }

  .swatch input:focus-visible + .dot,
  .more:focus-visible .dot {
    outline: 2px solid var(--link);
    outline-offset: 4px;
  }

  /* Un solo anillo: el de la muestra reemplaza al del botón (V5). */
  .more:focus-visible {
    outline: none;
  }

  .checker {
    background: repeating-conic-gradient(
        var(--check-b) 0 25%,
        var(--check-a) 0 50%
      )
      0 0 / 10px 10px;
  }

  .rainbow {
    background: conic-gradient(
      #e74c3c,
      #f1c40f,
      #2ecc71,
      #3498db,
      #9b59b6,
      #e74c3c
    );
  }

  /* Oculto pero presente: showPicker() lo abre junto a la muestra. */
  .picker {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    pointer-events: none;
  }
</style>
