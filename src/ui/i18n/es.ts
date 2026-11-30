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
  qualityLegend: 'Calidad',
  qualityHint: 'Puedes cambiarla después',
  qualityRecommended: 'Recomendada aquí',
  qualityDetailWarning:
    'En celulares, Máximo detalle puede cerrar la página por falta de memoria',
  fastName: 'Rápido',
  fastDesc: 'Para equipos con poca memoria o cuando hay apuro.',
  normalName: 'Normal',
  normalDesc: 'Para la mayoría de las fotos.',
  detailName: 'Máximo detalle',
  detailDesc: 'Para pelo y bordes finos. Mejor en un computador.',
  pickPhotos: 'Elegir fotos',
  dropHint: 'o arrástralas aquí · JPEG, PNG o WebP',
  soon: 'Muy pronto',
  privacyLine: 'Todo ocurre en tu navegador.',
  ogImageAlt: 'Contour: quita el fondo de tus fotos en el navegador',
};

export type Messages = Record<keyof typeof es, string>;
