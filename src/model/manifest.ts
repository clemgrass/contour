import data from './manifest.json';
import type { ModelManifest } from './types';

// El manifiesto que genera scripts/model/build-model.py. JSON no distingue
// `'gzip'` de cualquier texto: manifest.test.ts comprueba la forma y
// scripts/check-model.ts los SHA-256.
export const MANIFEST = data as ModelManifest;
