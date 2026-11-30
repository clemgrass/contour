import { readPref, writePref } from './prefs';

// La respuesta a "¿Guardar la calidad para tus próximas visitas?" (ADR 0023):
// `true` es "Guardar", `false` es "No guardar" y `null`, que no respondió.
// Si el navegador no deja guardar preferencias, vale solo para esta visita.

const KEY = 'contour:save-model';

export function readSaveModel(storage?: Storage | null): boolean | null {
  const value = storage === undefined ? readPref(KEY) : readPref(KEY, storage);
  return value === 'yes' ? true : value === 'no' ? false : null;
}

export function writeSaveModel(keep: boolean, storage?: Storage | null): void {
  const value = keep ? 'yes' : 'no';
  if (storage === undefined) writePref(KEY, value);
  else writePref(KEY, value, storage);
}
