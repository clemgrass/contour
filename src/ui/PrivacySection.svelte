<script lang="ts">
  import { t, type Lang } from './i18n';
  import { BROWSER_HELP, LICENSES_PATH, privacyId, REPO_URL } from './privacy';

  // La promesa de privacidad, escrita (#75, docs/specs/2026-12-03-privacidad.md;
  // ADR 0007). Va al final de la página y en el HTML prerenderizado: se lee
  // sin JS. Los enlaces abren en otra pestaña para no perder las fotos.
  let { lang }: { lang: Lang } = $props();
  const messages = $derived(t(lang));
  const titleId = $props.id();
  const helpLabel = (vendor: string) =>
    messages.privacyHelp.replace('{vendor}', vendor);
</script>

<!-- Sin espacios dentro del enlace: se verían junto a los paréntesis. -->
{#snippet newTab(href: string, text: string)}
  <!-- prettier-ignore -->
  <a {href} target="_blank" rel="noopener noreferrer">{text}<span class="sr-only">{` ${messages.newTab}`}</span></a>
{/snippet}

<!-- tabindex -1: jumpTo le da el foco, como un ancla. -->
<section
  class="privacy"
  id={privacyId(lang)}
  aria-labelledby={titleId}
  tabindex="-1"
>
  <h2 id={titleId}>{messages.privacyTitle}</h2>

  <p>
    <strong>{messages.privacyPhotosTitle}</strong>
    {messages.privacyPhotosBody}
  </p>

  <div>
    <p><strong>{messages.privacyStoredTitle}</strong></p>
    <ul>
      <li>{messages.privacyStoredModel}</li>
      <li>{messages.privacyStoredOffline}</li>
      <li>{messages.privacyStoredPrefs}</li>
    </ul>
    <p>{messages.privacyStoredEnd}</p>
  </div>

  <p>
    <strong>{messages.privacyTrackingTitle}</strong>
    {messages.privacyTrackingBody}
  </p>
  <p>
    <strong>{messages.privacyMetadataTitle}</strong>
    {messages.privacyMetadataBody}
  </p>
  <p>
    <strong>{messages.privacyHostTitle}</strong>
    {messages.privacyHostBody}
  </p>
  <p>
    <strong>{messages.privacyCodeTitle}</strong>
    {messages.privacyCodeBody}
    {@render newTab(REPO_URL, messages.privacyCodeLink)}.
  </p>
  <p>
    <strong>{messages.privacyLicensesTitle}</strong>
    {@render newTab(LICENSES_PATH, 'licencias.txt')}.
  </p>

  <h3>{messages.privacyEraseTitle}</h3>
  <p>{messages.privacyEraseIntro}</p>
  <ul class="browsers">
    {#each BROWSER_HELP as browser (browser.name.en)}
      <li>
        <strong>{browser.name[lang]}:</strong>
        {browser.path[lang]}
        <!-- prettier-ignore -->
        ({@render newTab(browser.help[lang], helpLabel(browser.vendor))})
      </li>
    {/each}
  </ul>
  <p>{messages.privacyEraseIos}</p>
</section>

<style>
  .privacy {
    display: grid;
    gap: var(--space-3);
    max-width: 640px;
    margin: 0 auto;
    padding: var(--space-8) var(--gutter) var(--space-12);
    border-top: 1px solid var(--line);
    color: var(--muted);
    font-size: 13.5px;
    line-height: 1.5;
  }

  h2 {
    color: var(--fg);
    font-size: 20px;
    font-weight: 650;
    letter-spacing: -0.01em;
  }

  h3 {
    margin-top: var(--space-3);
    color: var(--fg);
    font-size: 15px;
    font-weight: 600;
  }

  strong {
    color: var(--fg);
    font-weight: 600;
  }

  ul {
    display: grid;
    gap: var(--space-1);
    margin: var(--space-1) 0;
    padding-left: var(--space-5);
    list-style: disc;
  }

  a {
    color: var(--fg);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .browsers {
    gap: var(--space-2);
  }
</style>
