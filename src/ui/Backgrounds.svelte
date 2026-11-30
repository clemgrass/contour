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

  // Muestras de la spec de la app ("Fondo"). El blanco es #FFFFFF exacto.
  const presets = $derived([
    { id: 'transparent', label: messages.bgTransparent },
    { id: '#ffffff', label: messages.bgWhite },
    { id: '#000000', label: messages.bgBlack },
    { id: '#f5f5f7', label: messages.bgLight },
  ]);
  const current = $derived(
    value.kind === 'transparent'
      ? 'transparent'
      : presets.some((preset) => preset.id === value.color)
        ? value.color
        : 'custom',
  );
  let custom = $state('#0a66d8');
  let picker = $state<HTMLInputElement>();

  // "Otro color" abre el selector del sistema: un solo control a la vista.
  function openPicker() {
    if (!picker) return;
    try {
      picker.showPicker();
    } catch {
      picker.click();
    }
  }

  function pick(id: string) {
    onchange(
      id === 'transparent'
        ? { kind: 'transparent' }
        : { kind: 'color', color: id === 'custom' ? custom : id },
    );
  }
</script>

<div class="swatches" role="radiogroup" aria-labelledby="background-label">
  <span id="background-label" class="legend">{messages.backgroundLegend}</span>
  {#each presets as preset (preset.id)}
    <label class="swatch" title={preset.label}>
      <input
        type="radio"
        name="background"
        value={preset.id}
        checked={current === preset.id}
        onchange={() => pick(preset.id)}
      />
      <span
        class="dot"
        class:checker={preset.id === 'transparent'}
        style:background-color={preset.id === 'transparent' ? null : preset.id}
      ></span>
      <span class="sr-only">{preset.label}</span>
    </label>
  {/each}
  <!-- "Otro color" abre el selector nativo (spec visual, "Layout"). -->
  <label class="swatch custom" title={messages.bgCustom}>
    <input
      type="radio"
      name="background"
      value="custom"
      checked={current === 'custom'}
      onchange={() => pick('custom')}
      onclick={openPicker}
    />
    <span class="dot rainbow"></span>
    <span class="sr-only">{messages.bgCustom}</span>
  </label>
  <!-- El selector nativo no se ve: lo abre la muestra de "Otro color". -->
  <input
    bind:this={picker}
    class="picker"
    type="color"
    tabindex="-1"
    aria-hidden="true"
    bind:value={custom}
    oninput={() => pick('custom')}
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

  /* Solo se ve: el clic lo recibe el radio de abajo. */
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

  .swatch input:focus-visible + .dot {
    outline: 2px solid var(--link);
    outline-offset: 4px;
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
