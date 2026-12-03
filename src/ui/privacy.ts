import type { Lang } from './i18n';

// Datos de la sección de privacidad (#75, docs/specs/2026-12-03-privacidad.md).
// Las rutas y las URL salen de las ayudas oficiales, consultadas el
// 2026-12-03 (docs/investigacion/2026-12-03-borrar-datos-de-un-sitio.md).
// Rutas con "→": Figtree va recortada y "›" no está en el recorte.

export const REPO_URL = 'https://github.com/clemgrass/contour';
export const LICENSES_PATH = '/licencias.txt';

export function privacyId(lang: Lang): 'privacidad' | 'privacy' {
  return lang === 'es' ? 'privacidad' : 'privacy';
}

export interface BrowserHelp {
  name: Record<Lang, string>;
  // Dónde se borran las cookies y datos del sitio. Solo una línea: el
  // enlace a la ayuda oficial mantiene los pasos al día (decisión del
  // usuario, opción B).
  path: Record<Lang, string>;
  vendor: string;
  help: Record<Lang, string>;
}

const GOOGLE = 'https://support.google.com/chrome/answer/95647';
const EDGE_PAGE =
  'microsoft-edge/delete-cookies-in-microsoft-edge-63947406-40ac-c3b8-57b9-2a946a29ae09';

export const BROWSER_HELP: readonly BrowserHelp[] = [
  {
    name: { es: 'Chrome (computador)', en: 'Chrome (computer)' },
    path: {
      es: 'Configuración → Privacidad y seguridad → Cookies de terceros → Ver todos los datos y permisos de sitios',
      en: 'Settings → Privacy and security → Third-party cookies → See all site data and permissions',
    },
    vendor: 'Chrome',
    help: {
      es: `${GOOGLE}?hl=es&co=GENIE.Platform%3DDesktop`,
      en: `${GOOGLE}?hl=en&co=GENIE.Platform%3DDesktop`,
    },
  },
  {
    name: { es: 'Edge', en: 'Edge' },
    path: {
      es: 'Configuración → Privacidad, búsqueda y servicios → Cookies → Ver todas las cookies y datos del sitio',
      en: 'Settings → Privacy, search, and services → Cookies → See all cookies and site data',
    },
    vendor: 'Microsoft',
    help: {
      es: `https://support.microsoft.com/es-es/${EDGE_PAGE}`,
      en: `https://support.microsoft.com/en-us/${EDGE_PAGE}`,
    },
  },
  {
    name: { es: 'Firefox', en: 'Firefox' },
    path: {
      es: 'El escudo junto a la dirección → Limpiar cookies y datos del sitio',
      en: 'The shield next to the address → Clear cookies and site data',
    },
    vendor: 'Mozilla',
    help: {
      es: 'https://support.mozilla.org/es/kb/clear-cookies-and-site-data-firefox',
      en: 'https://support.mozilla.org/en-US/kb/clear-cookies-and-site-data-firefox',
    },
  },
  {
    name: { es: 'Safari (Mac)', en: 'Safari (Mac)' },
    path: {
      es: 'Ajustes → Privacidad → Gestionar datos de sitios web',
      en: 'Settings → Privacy → Manage Website Data',
    },
    vendor: 'Apple',
    help: {
      es: 'https://support.apple.com/es-es/guide/safari/sfri11471/mac',
      en: 'https://support.apple.com/guide/safari/manage-cookies-sfri11471/mac',
    },
  },
  {
    name: { es: 'Safari (iPhone)', en: 'Safari (iPhone)' },
    path: {
      es: 'Ajustes → Apps → Safari → Avanzado → Datos de sitios web. Borra los de todos los sitios.',
      en: 'Settings → Apps → Safari → Advanced → Website Data. It deletes data for every site.',
    },
    vendor: 'Apple',
    help: {
      es: 'https://support.apple.com/es-es/105082',
      en: 'https://support.apple.com/en-us/105082',
    },
  },
  {
    name: { es: 'Chrome (Android)', en: 'Chrome (Android)' },
    path: {
      es: 'En Contour: Más → Controles del sitio → Cookies → Eliminar',
      en: 'In Contour: More → Site controls → Cookies → Delete',
    },
    vendor: 'Chrome',
    help: {
      es: `${GOOGLE}?hl=es&co=GENIE.Platform%3DAndroid`,
      en: `${GOOGLE}?hl=en&co=GENIE.Platform%3DAndroid`,
    },
  },
  {
    name: { es: 'Samsung Internet', en: 'Samsung Internet' },
    // Samsung solo documenta borrar todo, y solo en inglés.
    path: {
      es: 'Ajustes → Datos de navegación personales → Eliminar datos de navegación. Borra los de todos los sitios.',
      en: 'Settings → Personal browsing data → Delete browsing data. It deletes data for every site.',
    },
    vendor: 'Samsung',
    help: {
      es: 'https://www.samsung.com/us/support/answer/ANS10010562',
      en: 'https://www.samsung.com/us/support/answer/ANS10010562',
    },
  },
];
