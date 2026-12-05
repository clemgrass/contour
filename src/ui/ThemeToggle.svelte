<script lang="ts">
  import { writePref } from './prefs';
  import { THEME_COLORS } from './web-manifest';

  let { label }: { label: string } = $props();

  // El tema efectivo: el elegido o, sin elección, el del sistema.
  function toggle() {
    const root = document.documentElement;
    const dark =
      root.dataset.theme === 'dark' ||
      (root.dataset.theme !== 'light' &&
        matchMedia('(prefers-color-scheme: dark)').matches);
    const next = dark ? 'light' : 'dark';
    root.dataset.theme = next;
    writePref('contour:theme', next);
    // La barra del navegador sigue al tema elegido, no al del sistema (V18).
    for (const meta of document.querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]',
    )) {
      meta.content = THEME_COLORS[next];
    }
  }
</script>

<!-- Los dos íconos van en el HTML y el CSS muestra uno según el tema: así el
prerender no depende del tema de quien visita. -->
<button type="button" class="icon-btn" aria-label={label} onclick={toggle}>
  <svg
    class="moon"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
  <svg
    class="sun"
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="4" />
    <path
      d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
    />
  </svg>
</button>

<style>
  .icon-btn {
    position: relative;
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: var(--r-pill);
    background: transparent;
    cursor: pointer;
    transition:
      background-color var(--dur-fast) var(--ease-out),
      transform var(--dur-press) var(--ease-out);
  }

  /* Área táctil de 44 px sin agrandar el botón (spec visual, "Botones"). */
  .icon-btn::after {
    content: '';
    position: absolute;
    inset: -8px;
  }

  .icon-btn:hover {
    background: var(--surface-2);
  }

  .icon-btn:active {
    transform: scale(0.97);
  }

  .sun {
    display: none;
  }

  :global(:root[data-theme='dark']) .moon {
    display: none;
  }

  :global(:root[data-theme='dark']) .sun {
    display: block;
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme='light'])) .moon {
      display: none;
    }

    :global(:root:not([data-theme='light'])) .sun {
      display: block;
    }
  }
</style>
