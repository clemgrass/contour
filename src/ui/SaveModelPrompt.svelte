<script lang="ts">
  import type { Quality } from '../segmentation';
  import { t, type Lang } from './i18n';
  import { pagePath } from './seo';

  // "¿Guardar la calidad para tus próximas visitas?" (ADR 0023). Aparece con
  // la primera descarga y no bloquea nada: el fondo se quita igual mientras
  // la persona no responde. Va dentro de la página, al final de la vista, sin
  // animación de entrada: con opacidad parcial, su texto no tendría el
  // contraste mínimo.
  let {
    lang,
    quality,
    bytes,
    onanswer,
    onprivacy,
  }: {
    lang: Lang;
    quality: Quality;
    bytes: number;
    onanswer: (keep: boolean) => void;
    // El inicio avisa antes de salir a Privacidad con fotos (#80).
    onprivacy?: (event: MouseEvent) => void;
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
  // "También puedes borrarla en {privacy}.": el enlace va en el medio.
  const erase = $derived(messages.saveModelErase.split('{privacy}'));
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
  <p class="body">
    {messages.saveModelBody.replace('{mb}', megabytes)}
    <!-- Decisión del usuario en el #51: dónde borrarla (#75). -->
    {erase[0]}<a href={pagePath(lang, 'privacy')} onclick={onprivacy}>
      {messages.privacyTitle}
    </a>{erase[1]}
  </p>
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
  }

  .title {
    font-size: 14px;
    font-weight: 600;
  }

  .body {
    color: var(--muted);
  }

  .body a {
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 2px;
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
</style>
