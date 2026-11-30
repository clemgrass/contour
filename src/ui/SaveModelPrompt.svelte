<script lang="ts">
  import type { Quality } from '../segmentation';
  import { t, type Lang } from './i18n';

  // "¿Guardar la calidad para tus próximas visitas?" (ADR 0023). Aparece con
  // la primera descarga y no bloquea nada: el fondo se quita igual mientras
  // la persona no responde. Va en el borde de abajo, como el aviso de idioma.
  let {
    lang,
    quality,
    bytes,
    onanswer,
  }: {
    lang: Lang;
    quality: Quality;
    bytes: number;
    onanswer: (keep: boolean) => void;
  } = $props();
  const messages = $derived(t(lang));
  const names = $derived<Record<Quality, string>>({
    fast: messages.fastName,
    normal: messages.normalName,
    detail: messages.detailName,
  });
  // MB decimales, como el paso de descarga.
  const megabytes = $derived(String(Math.round(bytes / 1_000_000)));
  const titleId = $props.id();
</script>

<section
  class="prompt"
  aria-label={messages.saveModelRegion}
  aria-describedby={titleId}
  aria-live="polite"
>
  <p class="title" id={titleId}>
    {messages.saveModelTitle.replace('{quality}', names[quality])}
  </p>
  <p class="body">{messages.saveModelBody.replace('{mb}', megabytes)}</p>
  <div class="actions">
    <button class="btn primary" type="button" onclick={() => onanswer(true)}>
      {messages.saveModelYes}
    </button>
    <button class="btn secondary" type="button" onclick={() => onanswer(false)}>
      {messages.saveModelNo}
    </button>
  </div>
</section>

<style>
  .prompt {
    display: grid;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px solid var(--line);
    border-radius: var(--r);
    background: var(--surface);
    font-size: 13px;
    animation: prompt-in var(--dur-base) var(--ease-out);
  }

  .title {
    font-size: 14px;
    font-weight: 600;
  }

  .body {
    color: var(--muted);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-top: var(--space-1);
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

  @keyframes prompt-in {
    from {
      opacity: 0;
      transform: translateY(8px);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .prompt {
      animation: none;
    }
  }
</style>
