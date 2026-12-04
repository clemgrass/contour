<script lang="ts">
  import { onMount } from 'svelte';

  // Una confirmación antes de algo que no se deshace: salir a Privacidad con
  // fotos cargadas (#80) o borrar lo guardado (#76). Sin `no`, es un aviso
  // con un solo botón (la pestaña se cayó, #77). Un `<dialog>` modal, como
  // el de calidad: hoja inferior en el celular y panel centrado en
  // escritorio. "No", Esc o un clic en el fondo lo cierran.
  let {
    title,
    body,
    yes,
    no,
    onyes,
    onno,
  }: {
    title: string;
    body: string;
    yes: string;
    no?: string;
    onyes: () => void;
    onno?: () => void;
  } = $props();
  // Un id por instancia; Svelte permite un solo `$props.id()`.
  const id = $props.id();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;

  let dialog = $state<HTMLDialogElement>();
  let yesButton = $state<HTMLButtonElement>();
  let noButton = $state<HTMLButtonElement>();

  // El foco parte en "No": un Enter de más no borra nada. En un aviso, en su
  // único botón.
  onMount(() => {
    dialog?.showModal();
    (noButton ?? yesButton)?.focus();
  });

  // Un clic en el fondo cae en el propio `<dialog>`: el panel lo cubre por
  // dentro.
  function backdrop(event: MouseEvent) {
    if (event.target === dialog) dialog.close();
  }
</script>

<dialog
  bind:this={dialog}
  aria-labelledby={titleId}
  aria-describedby={bodyId}
  onclose={onno ?? onyes}
  onclick={backdrop}
>
  <div class="panel">
    <h2 id={titleId}>{title}</h2>
    <p id={bodyId}>{body}</p>
    <div class="actions">
      <button
        bind:this={yesButton}
        class="btn primary"
        type="button"
        onclick={onyes}
      >
        {yes}
      </button>
      {#if no !== undefined}
        <button
          bind:this={noButton}
          class="btn secondary"
          type="button"
          onclick={() => dialog?.close()}
        >
          {no}
        </button>
      {/if}
    </div>
  </div>
</dialog>

<style>
  /* Celular: hoja inferior, de todo el ancho y pegada abajo. */
  dialog {
    width: 100%;
    max-width: none;
    margin: auto 0 0;
    padding: 0;
    /* El borde separa el panel del fondo en el tema oscuro, donde los dos
       son negros. */
    border: 0;
    border-top: 1px solid var(--line);
    border-radius: var(--r) var(--r) 0 0;
    background: var(--bg);
    color: var(--fg);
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
  }

  p {
    color: var(--muted);
    font-size: 14px;
    line-height: 1.5;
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

  /* Escritorio: un panel de 400 px, centrado. */
  @media (min-width: 768px) {
    dialog {
      width: 400px;
      margin: auto;
      border: 1px solid var(--line);
      border-radius: var(--r);
      box-shadow: 0 12px 40px rgb(0 0 0 / 18%);
    }

    .panel {
      padding: var(--space-5);
    }
  }
</style>
