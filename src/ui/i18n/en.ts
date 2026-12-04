import type { Messages } from './es';

export const en: Messages = {
  metaTitle: 'Remove Background from Photos Free, No Upload · Contour',
  metaDescription:
    'Remove the background from your photos in your browser. Free, no account, no upload: your photos never leave your device. Download a transparent or colored PNG.',
  heroTitle: 'Remove the background from your photos.',
  langCode: 'EN',
  langSwitchLabel: 'English',
  langHint: 'This page is also in English',
  langHintClose: 'Close',
  themeToggle: 'Change theme',
  heroLead: 'Free, no account. Your photos never leave your device.',
  qualityLegend: 'Quality',
  qualityHint: 'You can change it later',
  qualityRecommended: 'Recommended here',
  qualityDetailWarning:
    'On phones, Maximum detail may close the page if it runs out of memory',
  fastName: 'Fast',
  fastDesc: "For devices with little memory, or when you're in a hurry.",
  normalName: 'Normal',
  normalDesc: 'For most photos.',
  detailName: 'Maximum detail',
  detailDesc: 'For hair and fine edges. Best on a computer.',
  pickPhotos: 'Choose photos',
  dropHint: 'or drag them here · JPEG, PNG or WebP',
  privacyLine: 'Everything happens in your browser.',
  ogImageAlt: 'Contour: remove the background from your photos in your browser',
  errorUnsupported: 'Unsupported format. Use JPEG, PNG or WebP.',
  errorHeic: 'This photo is HEIC. Export it as JPEG and try again.',
  errorTooLarge: 'This photo is too large ({mp} MP). The maximum is 50 MP.',
  errorTooHeavy: 'This photo is over 100 MB. The maximum is 100 MB.',
  errorDecode: "Couldn't open this photo. It may be damaged.",
  remove: 'Remove',
  dropHere: 'Drop to add',
  cancel: 'Cancel',
  startOver: 'Start over',
  progressLabel: 'Progress',
  errorUnexpected: 'Something went wrong.',
  // "Copiar diagnóstico" y navegador no compatible (#78).
  diagnosisShow: 'See diagnostics',
  diagnosisCopy: 'Copy diagnostics',
  diagnosisCopied: 'Copied',
  diagnosisSelect: 'Select the text and copy it',
  unsupportedBrowser:
    "Your browser can't run Contour. Update it or try another one.",
  // Máscara vacía (ADR 0024).
  errorNoSubject:
    "We couldn't find a clear subject in this photo. Try another quality.",
  // Errores del motor (#52): completo y corto para la fila.
  errorOffline:
    "You're offline. The first time, you need internet to download the quality.",
  errorDownloadFailed: "The download stopped. We'll pick up where it left off.",
  errorIntegrity: 'The download arrived damaged. Try again later.',
  errorOutOfMemory:
    'Your device ran out of memory. Try Fast or close other tabs.',
  errorOutOfMemoryFast:
    'Your device ran out of memory. Close other tabs and try again.',
  shortOffline: 'Offline',
  shortDownloadFailed: 'Download stopped',
  shortIntegrity: 'Download damaged',
  shortOutOfMemory: 'Out of memory',
  statusPaused: 'Paused · {reason}',
  redoFast: 'Redo with Fast',
  storageFull:
    "There's no space to save the quality. It will work for this visit only.",
  storageFullOk: 'Got it',
  stepDownload: 'Downloading the {quality} quality · {loaded} of {total} MB',
  stepPrepare: 'Preparing',
  stepSegment: 'Removing the background from {name}',
  stepReady: 'Ready to download',
  progressAnnounce: '{percent} % done',
  stepDownloadStart: 'Downloading the {quality} quality',
  before: 'Before',
  after: 'After',
  compareLabel: 'Compare before and after',
  backgroundLegend: 'Background',
  bgTransparent: 'Transparent',
  bgWhite: 'White',
  bgBlack: 'Black',
  bgLight: 'Light gray',
  bgCustom: 'Other color',
  download: 'Download PNG',
  // En el celular abre el menú de compartir (decisión del usuario, 2026-11-30).
  savePng: 'Save PNG',
  resultSuffix: 'no-background',
  batchTitle: 'Batch',
  batchSummary: '{done} of {total} ready',
  addPhotos: 'Add photos',
  statusQueued: 'Queued',
  statusOpening: 'Opening photo…',
  statusQueuedAt: 'Queued · {n}',
  statusWaiting: 'Waiting for the quality…',
  statusProcessing: 'Removing the background…',
  statusDone: 'Ready',
  retry: 'Retry',
  saveAll: 'Save all',
  allSaved: 'All saved',
  saveOne: 'Save 1 photo',
  saveMany: 'Save {n} photos',
  saveStepSuffix: ' · {i} of {total}',
  savingOne: 'Saving 1 photo…',
  savingMany: 'Saving {n} photos…',
  statusSaved: 'Saved',
  inNextSave: 'In the next save',
  shareFailed: "Couldn't share.",
  downloadZip: 'Download ZIP',
  // ¿Guardar la calidad? (ADR 0023).
  saveModelRegion: 'Save the quality',
  saveModelTitle: 'Save the {quality} quality for your next visits?',
  saveModelBody:
    "If you save it, you usually won't need to download it again ({mb} MB) when you open Contour again, even after closing the tab or the browser. The browser may delete it on its own, for example if it runs low on space. If you don't save it, it downloads every time you open the page. While you decide, we keep removing the background. You'll also be able to use Contour offline.",
  saveModelYes: 'Save',
  saveModelNo: "Don't save",
  // Instalar en el celular (#72, docs/specs/2026-12-03-instalar.md).
  installRegion: 'Install Contour',
  installTitle: 'Add Contour to your home screen',
  installBody: 'Open it like an app, even offline.',
  installYes: 'Install',
  installNo: 'Not now',
  installIosBody:
    'To add it to your Home Screen: Share → Add to Home Screen. The installed app downloads the quality once more.',
  installIosOk: 'Got it',
  // Cambiar la calidad y rehacer (docs/specs/2026-12-02-cambiar-calidad.md).
  qualityChip: 'Quality: {quality}',
  qualityApply: 'Use this quality',
  redoTitle: 'Redo “{name}” with…',
  redo: 'Redo',
  redoWith: 'Redo with…',
  redoOther: 'Redo with another quality',
  // Sección de privacidad (#75, docs/specs/2026-12-03-privacidad.md).
  privacyTitle: 'Privacy',
  privacyPhotosTitle: 'Your photos never leave your device.',
  privacyPhotosBody:
    "Contour removes the background in your browser. We don't upload, keep or see your photos.",
  privacyStoredTitle: 'What your browser keeps:',
  privacyStoredSaved:
    "if you chose “Save”, the quality you downloaded, so you don't download it again, and the page, so you can use it offline;",
  privacyStoredPrefs:
    'your theme, your language, your answer to “Save” and whether we already offered to install Contour.',
  privacyStoredEnd:
    'Nothing else. Your browser may delete the quality on its own if it runs low on space; then it downloads again.',
  privacyTrackingTitle: 'No analytics, no cookies.',
  privacyTrackingBody: "We don't track who uses Contour.",
  privacyMetadataTitle: 'The PNG has no metadata.',
  privacyMetadataBody:
    "Your photo's location and camera details don't carry over to the result.",
  privacyHostTitle: 'What the host sees.',
  privacyHostBody:
    'Cloudflare serves the page. If a request to the site fails, your browser may report the error to Cloudflare, without your photos.',
  privacyCodeTitle: 'Open source.',
  privacyCodeBody: 'Contour is open source, under the MIT license:',
  privacyCodeLink: 'see the code',
  privacyLicensesTitle: 'Third-party licenses:',
  privacyEraseTitle: "How to delete what's stored",
  privacyEraseIntro:
    "You can also delete it yourself, with Contour's cookies and site data in your browser:",
  privacyEraseIos:
    'If you added Contour to your iPhone Home Screen, the app keeps its own data, separate from Safari.',
  privacyHelp: '{vendor} Help',
  newTab: '(opens in a new tab)',
  saveModelErase: 'You can also delete it in {privacy}.',
  // Privacidad en su propia página (#80, docs/specs/2026-12-04-pagina-privacidad.md).
  privacyMetaTitle: 'Privacy · Contour',
  privacyMetaDescription:
    'What Contour does with your photos, what your browser keeps and how to delete it. Everything happens on your device.',
  privacyBack: 'Back to Contour',
  leaveTitle: 'Leave for Privacy?',
  leaveBody:
    'Your photos and all their progress will be lost, including the ones in the queue. Download the ones you want to keep first.',
  leaveYes: 'Leave',
  leaveNo: 'Stay',
  // "Borrar" lo guardado (#76, docs/specs/2026-12-04-boton-borrar.md).
  storedLine: 'Stored in this browser: {size}.',
  storedSizeMb: '{mb} MB',
  storedSizeSmall: 'less than 1 MB',
  storedNone: 'Nothing is stored in this browser.',
  storedErase: 'Delete',
  storedBusy: 'Wait for the batch in your other tab to finish.',
  storedDone: 'Done. What was stored is deleted.',
  storedFailed:
    "Couldn't delete everything. Try again, or delete it yourself below.",
  // Aviso si la pestaña se cayó (#77, docs/specs/2026-12-04-aviso-caida.md).
  crashTitle: 'The page closed',
  crashBody:
    "It closed while removing the background with {quality}, probably because it ran out of memory. Your photos weren't saved. {advice}",
  crashAdviceDetail: 'Try Normal or Fast.',
  crashAdviceNormal: 'Try Fast.',
  crashAdviceFast: 'Close other tabs and try again.',
  crashOk: 'Got it',
  privacyStoredCrash:
    "while we remove a background, the quality in use, so we can tell you if the page closes; it's deleted when done;",
  eraseTitle: "Delete what's stored?",
  eraseBody:
    'The downloaded quality and the offline copy will be deleted. Next time it will download again, and Contour will ask again whether to save it. Your browser may keep a copy in its cache; to remove it, delete it yourself below.',
};
