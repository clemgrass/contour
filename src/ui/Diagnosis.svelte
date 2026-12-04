<script lang="ts">
  import { t, type Lang } from './i18n';

  // "Copiar diagnóstico" (#78, docs/specs/2026-12-04-diagnostico.md): el
  // texto se ve antes de copiarlo. Nunca lleva la foto ni su nombre.
  let { lang, text }: { lang: Lang; text: string } = $props();
  const messages = $derived(t(lang));
  let block = $state<HTMLPreElement>();
  let copied = $state<'copied' | 'select' | null>(null);

  async function copy() {
    try {
      // Sin contexto seguro no hay portapapeles: se elige a mano.
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(text);
      copied = 'copied';
    } catch {
      // El portapapeles falló: el texto queda seleccionado para copiarlo.
      const selection = getSelection();
      if (block && selection) selection.selectAllChildren(block);
      copied = 'select';
    }
  }
</script>

<details class="diagnosis">
  <summary>{messages.diagnosisShow}</summary>
  <!-- Se puede desplazar con el teclado: por eso recibe el foco. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <pre bind:this={block} tabindex="0" data-testid="diagnosis-text">{text}</pre>
  <div class="row">
    <button class="btn secondary" type="button" onclick={copy}>
      {messages.diagnosisCopy}
    </button>
    <p class="said" role="status">
      {copied === 'copied'
        ? messages.diagnosisCopied
        : copied === 'select'
          ? messages.diagnosisSelect
          : ''}
    </p>
  </div>
</details>

<style>
  .diagnosis {
    width: 100%;
  }

  /* Sin el triángulo del navegador (display: flex lo quita): un chevron
  que gira al abrir dice que se despliega. */
  summary {
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--link);
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }

  summary::before {
    content: '';
    width: 7px;
    height: 7px;
    border-right: 2px solid currentColor;
    border-bottom: 2px solid currentColor;
    transform: rotate(-45deg);
    transition: transform var(--dur-fast) var(--ease-out);
  }

  details[open] summary::before {
    transform: rotate(45deg);
  }

  @media (prefers-reduced-motion: reduce) {
    summary::before {
      transition: none;
    }
  }

  pre {
    max-height: 240px;
    margin: var(--space-2) 0 var(--space-3);
    padding: var(--space-3);
    overflow: auto;
    border-radius: 12px;
    background: var(--surface-2);
    color: var(--fg);
    font:
      12px/1.5 ui-monospace,
      SFMono-Regular,
      Menlo,
      Consolas,
      monospace;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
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
  }

  .secondary {
    background: var(--surface-2);
    color: var(--fg);
  }

  .said {
    color: var(--muted);
    font-size: 13px;
  }
</style>
