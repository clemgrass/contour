import { readPref, writePref } from '../prefs';

// Cuándo se ofrece agregar Contour a la pantalla de inicio (#72,
// docs/specs/2026-12-03-instalar.md): solo en el celular, después de
// "Guardar", y una sola vez.

// `android` es cualquier celular que no es iOS: lo que importa es que Chrome
// dispara `beforeinstallprompt`.
export type Platform = 'android' | 'ios' | 'desktop';
export type Offer = 'none' | 'android' | 'ios';
export type Remembered = 'dismissed' | 'installed' | null;

// Ninguna API dice "esto es iOS": se mira el user agent. El iPad con
// iPadOS 13 o más se presenta como un Mac; se lo reconoce por la pantalla
// táctil. Vale para cualquier navegador de iOS: todos agregan a inicio con
// Compartir.
export function detectPlatform(env: {
  userAgent: string;
  maxTouchPoints: number;
  coarsePointer: boolean;
}): Platform {
  if (/iPhone|iPad|iPod/.test(env.userAgent)) return 'ios';
  if (/Macintosh/.test(env.userAgent) && env.maxTouchPoints > 1) return 'ios';
  // El mismo criterio que elige la calidad por defecto.
  return env.coarsePointer ? 'android' : 'desktop';
}

export function installOffer(state: {
  saveAnswer: boolean | null;
  platform: Platform;
  standalone: boolean;
  remembered: Remembered;
  promptReady: boolean;
  storageFull: boolean;
}): Offer {
  if (state.saveAnswer !== true || state.platform === 'desktop') return 'none';
  if (state.standalone || state.remembered !== null) return 'none';
  // Sin espacio, la calidad no quedó guardada y la app no abriría sin red.
  if (state.storageFull) return 'none';
  if (state.platform === 'ios') return 'ios';
  // En Android, solo cuando Chrome ya dejó instalar.
  return state.promptReady ? 'android' : 'none';
}

const KEY = 'contour:install-offer';

export function readInstallOffer(storage?: Storage | null): Remembered {
  const value = storage === undefined ? readPref(KEY) : readPref(KEY, storage);
  return value === 'dismissed' || value === 'installed' ? value : null;
}

export function writeInstallOffer(
  value: 'dismissed' | 'installed',
  storage?: Storage | null,
): void {
  if (storage === undefined) writePref(KEY, value);
  else writePref(KEY, value, storage);
}
