// Textos en español (ADR 0012). Las claves de este archivo definen `Messages`:
// si `en.ts` no tiene alguna, TypeScript falla.
export const es = {
  metaTitle: 'Quitar fondo de fotos gratis, sin subirlas · Contour',
  metaDescription:
    'Quita el fondo de tus fotos en el navegador. Gratis, sin cuenta y sin subir nada: tus fotos nunca salen de tu equipo. Descarga un PNG transparente o con color.',
  heroTitle: 'Quita el fondo de tus fotos.',
  langCode: 'ES',
  langSwitchLabel: 'Español',
  langHint: 'Esta página también está en español',
  langHintClose: 'Cerrar',
  themeToggle: 'Cambiar tema',
  heroLead: 'Gratis y sin cuentas. Tus fotos nunca salen de tu equipo.',
};

export type Messages = Record<keyof typeof es, string>;
