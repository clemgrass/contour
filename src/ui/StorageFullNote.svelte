<script lang="ts">
  import { onMount } from 'svelte';
  import { t, type Lang } from './i18n';

  // "No hay espacio para guardar la calidad" (#52; spec de la app, "Errores",
  // `storage-full`). Es una nota, no un error: la foto sigue desde la
  // memoria. Va donde estaba la pregunta "¿Guardar la calidad?", con su
  // mismo aspecto.
  // La lee la región viva fija de App, no esta nota. Si aparece justo
  // después de tocar "Guardar", ese botón ya no existe: el foco viene aquí en
  // vez de perderse en el body.
  let { lang, ondismiss }: { lang: Lang; ondismiss: () => void } = $props();
  const messages = $derived(t(lang));
  let button = $state<HTMLButtonElement>();
  onMount(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) button?.focus();
  });
</script>

<section class="note">
  <p>{messages.storageFull}</p>
  <div class="actions">
    <button class="btn" type="button" onclick={ondismiss} bind:this={button}>
      {messages.storageFullOk}
    </button>
  </div>
</section>

<style>
  .note {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    font-size: 13px;
  }

  .actions {
    display: flex;
    margin-top: var(--space-1);
  }

  .btn {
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
  .btn:active {
    transform: scale(0.97);
  }
</style>
