import './styles/font-fallback.css';
import './styles/tokens.css';
import './styles/base.css';
import { hydrate, mount } from 'svelte';
import App from './App.svelte';
import { parseLang } from './i18n';
import { captureInstallPrompt } from './install/prompt';

const target = document.getElementById('app');
if (!target) {
  throw new Error('Falta el elemento #app en index.html');
}

// El prerender escribe el idioma en <html lang> (ADR 0019 y 0020).
const lang = parseLang(document.documentElement.lang);

// Antes de montar: Chrome puede ofrecer instalar antes de que la app exista,
// y ese evento se cancela siempre (#72).
captureInstallPrompt(window);

// `vite dev` sirve la plantilla sin prerender: ahí no hay nada que hidratar.
if (import.meta.env.DEV) {
  mount(App, { target, props: { lang } });
} else {
  hydrate(App, { target, props: { lang } });
}
