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
  privacyLine: 'Todo ocurre en tu navegador.',
  ogImageAlt: 'Contour: quita el fondo de tus fotos en el navegador',
  errorUnsupported: 'Formato no compatible. Usa JPEG, PNG o WebP.',
  errorHeic: 'Esta foto es HEIC. Expórtala como JPEG y vuelve a intentarlo.',
  errorTooLarge: 'La foto es muy grande ({mp} MP). El máximo es 50 MP.',
  errorTooHeavy: 'La foto pesa más de 100 MB. El máximo es 100 MB.',
  errorDecode: 'No se pudo abrir la foto. Puede estar dañada.',
  remove: 'Quitar',
  dropHere: 'Suelta para agregar',
  cancel: 'Cancelar',
  startOver: 'Empezar de nuevo',
  progressLabel: 'Progreso',
  errorUnexpected: 'Algo salió mal.',
  // "Copiar diagnóstico" y navegador no compatible (#78).
  diagnosisShow: 'Ver diagnóstico',
  diagnosisCopy: 'Copiar diagnóstico',
  diagnosisCopied: 'Copiado',
  diagnosisSelect: 'Selecciona el texto y cópialo',
  unsupportedBrowser:
    'Tu navegador no puede ejecutar Contour. Actualízalo o prueba con otro.',
  // Máscara vacía (ADR 0024).
  errorNoSubject:
    'No encontramos un sujeto claro en esta foto. Prueba con otra calidad.',
  // Errores del motor (#52): completo y corto para la fila.
  errorOffline:
    'Sin conexión. La primera vez hace falta internet para descargar la calidad.',
  errorDownloadFailed: 'Se cortó la descarga. Retomamos donde quedó.',
  errorIntegrity: 'La descarga llegó dañada. Vuelve a intentarlo más tarde.',
  errorOutOfMemory:
    'Tu equipo se quedó sin memoria. Prueba con Rápido o cierra otras pestañas.',
  errorOutOfMemoryFast:
    'Tu equipo se quedó sin memoria. Cierra otras pestañas y vuelve a intentarlo.',
  shortOffline: 'Sin conexión',
  shortDownloadFailed: 'Se cortó la descarga',
  shortIntegrity: 'Descarga dañada',
  shortOutOfMemory: 'Sin memoria',
  statusPaused: 'En pausa · {reason}',
  redoFast: 'Rehacer con Rápido',
  storageFull:
    'No hay espacio para guardar la calidad. Funcionará solo en esta visita.',
  storageFullOk: 'Entendido',
  stepDownload: 'Descargando la calidad {quality} · {loaded} de {total} MB',
  stepPrepare: 'Preparando',
  stepSegment: 'Quitando el fondo de {name}',
  stepReady: 'Listo para descargar',
  progressAnnounce: '{percent} % listo',
  stepDownloadStart: 'Descargando la calidad {quality}',
  before: 'Antes',
  after: 'Después',
  compareLabel: 'Comparar antes y después',
  backgroundLegend: 'Fondo',
  bgTransparent: 'Transparente',
  bgWhite: 'Blanco',
  bgBlack: 'Negro',
  bgLight: 'Gris claro',
  bgCustom: 'Otro color',
  download: 'Descargar PNG',
  // En el celular abre el menú de compartir (decisión del usuario, 2026-11-30).
  savePng: 'Guardar PNG',
  resultSuffix: 'sin-fondo',
  batchTitle: 'Lote',
  batchSummary: '{done} de {total} listas',
  addPhotos: 'Agregar fotos',
  statusQueued: 'En cola',
  statusOpening: 'Abriendo la foto…',
  statusQueuedAt: 'En cola · {n}',
  statusWaiting: 'Esperando la calidad…',
  statusProcessing: 'Quitando el fondo…',
  statusDone: 'Lista',
  retry: 'Reintentar',
  saveAll: 'Guardar todo',
  allSaved: 'Todo guardado',
  saveOne: 'Guardar 1 foto',
  saveMany: 'Guardar {n} fotos',
  saveStepSuffix: ' · {i} de {total}',
  savingOne: 'Guardando 1 foto…',
  savingMany: 'Guardando {n} fotos…',
  statusSaved: 'Guardada',
  inNextSave: 'En el próximo guardado',
  shareFailed: 'No se pudo compartir.',
  downloadZip: 'Descargar ZIP',
  // ¿Guardar la calidad? (ADR 0023).
  saveModelRegion: 'Guardar la calidad',
  saveModelTitle: '¿Guardar la calidad {quality} para tus próximas visitas?',
  saveModelBody:
    'Si la guardas, normalmente no tendrás que descargarla de nuevo ({mb} MB) cuando vuelvas a abrir Contour, aunque cierres la pestaña o el navegador. El navegador puede borrarla por su cuenta, por ejemplo si le falta espacio. Si no la guardas, se descarga cada vez que abras la página. Mientras decides, seguimos quitando el fondo. También podrás usar Contour sin conexión.',
  saveModelYes: 'Guardar',
  saveModelNo: 'No guardar',
  // Instalar en el celular (#72, docs/specs/2026-12-03-instalar.md).
  installRegion: 'Instalar Contour',
  installTitle: 'Agrega Contour a tu pantalla de inicio',
  installBody: 'Ábrela como una app, también sin conexión.',
  installYes: 'Instalar',
  installNo: 'Ahora no',
  installIosBody:
    'Para tenerla en tu pantalla de inicio: Compartir → Agregar a inicio. La app instalada descarga la calidad una vez más.',
  installIosOk: 'Entendido',
  // Cambiar la calidad y rehacer (docs/specs/2026-12-02-cambiar-calidad.md).
  qualityChip: 'Calidad: {quality}',
  qualityApply: 'Usar esta calidad',
  // Comillas “ ”: el subset de Figtree no trae « ».
  redoTitle: 'Rehacer “{name}” con…',
  redo: 'Rehacer',
  redoWith: 'Rehacer con…',
  redoOther: 'Rehacer con otra calidad',
  // Sección de privacidad (#75, docs/specs/2026-12-03-privacidad.md).
  privacyTitle: 'Privacidad',
  privacyPhotosTitle: 'Tus fotos no salen de tu equipo.',
  privacyPhotosBody:
    'Contour quita el fondo en tu navegador. No subimos tus fotos, no las guardamos y no las vemos.',
  privacyStoredTitle: 'Qué guarda tu navegador:',
  // Sin "Guardar" no se guarda nada (ADR 0023).
  privacyStoredSaved:
    'si elegiste “Guardar”, la calidad que descargaste, para no bajarla de nuevo, y la página, para usarla sin conexión;',
  privacyStoredPrefs:
    'tu tema, tu idioma, tu respuesta a “Guardar” y si ya te ofrecimos instalar Contour.',
  privacyStoredEnd:
    'Nada más. Tu navegador puede borrar la calidad por su cuenta si le falta espacio; entonces se descarga de nuevo.',
  privacyTrackingTitle: 'Sin analytics ni cookies.',
  privacyTrackingBody: 'No medimos quién usa Contour.',
  privacyMetadataTitle: 'El PNG no lleva metadatos.',
  privacyMetadataBody:
    'La ubicación y los datos de la cámara de tu foto no pasan al resultado.',
  privacyHostTitle: 'Lo que ve el hosting.',
  privacyHostBody:
    'Cloudflare sirve la página. Si una petición al sitio falla, tu navegador puede avisarle a Cloudflare del error, sin tus fotos.',
  privacyCodeTitle: 'Código abierto.',
  privacyCodeBody: 'Contour es código abierto, con licencia MIT:',
  privacyCodeLink: 'ver el código',
  privacyLicensesTitle: 'Licencias de terceros:',
  privacyEraseTitle: 'Cómo borrar lo guardado',
  privacyEraseIntro:
    'También puedes borrarlo a mano, con las cookies y datos del sitio de Contour en tu navegador:',
  privacyEraseIos:
    'Si instalaste Contour en la pantalla de inicio del iPhone, la app guarda lo suyo aparte de Safari.',
  privacyHelp: 'Ayuda de {vendor}',
  newTab: '(se abre en otra pestaña)',
  saveModelErase: 'También puedes borrarla en {privacy}.',
  // Privacidad en su propia página (#80, docs/specs/2026-12-04-pagina-privacidad.md).
  privacyMetaTitle: 'Privacidad · Contour',
  privacyMetaDescription:
    'Qué hace Contour con tus fotos, qué guarda tu navegador y cómo borrarlo. Todo ocurre en tu equipo.',
  privacyBack: 'Volver a Contour',
  leaveTitle: '¿Salir a Privacidad?',
  leaveBody:
    'Se perderán tus fotos y todo su progreso, también las que están en cola. Descarga antes las que quieras conservar.',
  leaveYes: 'Salir',
  leaveNo: 'Quedarme',
  // "Borrar" lo guardado (#76, docs/specs/2026-12-04-boton-borrar.md).
  storedLine: 'Guardado en este navegador: {size}.',
  storedSizeMb: '{mb} MB',
  storedSizeSmall: 'menos de 1 MB',
  storedNone: 'No hay nada guardado en este navegador.',
  storedErase: 'Borrar',
  storedBusy: 'Espera a que termine el lote en tu otra pestaña.',
  storedDone: 'Listo. Se borró lo guardado.',
  storedFailed:
    'No se pudo borrar todo. Prueba de nuevo o bórralo a mano, abajo.',
  // Aviso si la pestaña se cayó (#77, docs/specs/2026-12-04-aviso-caida.md).
  crashTitle: 'La página se cerró',
  crashBody:
    'Se cerró mientras quitaba el fondo con {quality}, probablemente por falta de memoria. Tus fotos no se guardaron. {advice}',
  crashAdviceDetail: 'Prueba con Normal o Rápido.',
  crashAdviceNormal: 'Prueba con Rápido.',
  crashAdviceFast: 'Cierra otras pestañas y vuelve a intentarlo.',
  crashOk: 'Entendido',
  privacyStoredCrash:
    'mientras quitamos el fondo, la calidad en uso, para avisarte si la página se cierra; se borra al terminar;',
  eraseTitle: '¿Borrar lo guardado?',
  eraseBody:
    'Se borrarán la calidad descargada y la copia para usar sin conexión. La próxima vez se descargará de nuevo y Contour volverá a preguntar si quieres guardarla. Tu navegador puede conservar una copia en su caché; para quitarla, bórrala a mano abajo.',
};

export type Messages = Record<keyof typeof es, string>;
