import './styles/font-fallback.css';
import './styles/tokens.css';
import './styles/base.css';
import { hydrate, mount } from 'svelte';
import PrivacyPage from './PrivacyPage.svelte';
import { parseLang } from './i18n';
import { captureInstallPrompt } from './install/prompt';

// La página de privacidad (#80): sin el código de la app, solo el texto, el
// tema, el chip de idioma y el aviso de idioma.
const target = document.getElementById('app');
if (!target) {
  throw new Error('Falta el elemento #app en privacy.html');
}

// Como en el inicio: la página lleva el manifest, y la única oferta de
// instalar es la de Contour, después de "Guardar" (#72).
captureInstallPrompt(window);

// El prerender escribe el idioma en <html lang> (ADR 0019 y 0020).
const lang = parseLang(document.documentElement.lang);

if (import.meta.env.DEV) {
  mount(PrivacyPage, { target, props: { lang } });
} else {
  hydrate(PrivacyPage, { target, props: { lang } });
}
