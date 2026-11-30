# Guardar todo: plan de implementación (issue 45)

> **Para agentes:** sub-skill requerida: superpowers:executing-plans. Los pasos usan casillas (`- [ ]`).

**Meta:** "Guardar todo" en el lote: compartir en grupos en el celular y ZIP propio en los demás casos.

**Arquitectura:**
- `image/crc32.ts` e `image/zip.ts`, puros.
- El worker de composición devuelve el CRC del PNG.
- `ui/save-plan.ts` reparte los pasos.
- `ui/save.svelte.ts` lleva la secuencia y llama a `share()` o descarga.
- `BatchList` muestra el botón.

**Spec:** `docs/specs/2026-11-30-guardar-todo.md`.

## Restricciones globales
- **Sin dependencias nuevas.**
- **Ningún PNG se lee ni se copia en el hilo principal.**
- **`share()` se llama en el mismo toque**, sin trabajo pesado antes.
- **Textos** en `es` y `en`.
- Los commits terminan con la línea `Co-Authored-By` de Claude.

## Foco de revisión
1. **Una foto de 50 MiB o más entre otras chicas:** va sola, como descarga, y el resto mantiene el orden. Test en la tarea 3.
2. **Cerrar el menú y volver a tocar:** comparte el mismo paso, no el siguiente. Test en la tarea 5.
3. **Quitar una foto o cambiar el fondo a mitad de la secuencia:** se reinicia sin guardar una foto quitada ni un PNG viejo. Test en la tarea 4.
4. **Nombres con tildes o repetidos dentro del ZIP:** UTF-8 y ` (2)`. Test en las tareas 2 y 3.
5. **Un ZIP que pasa de 4 GiB:** se parte. Test en la tarea 3, con un límite inyectado.

---

### Tarea 1: spec y plan
- [ ] Commit `docs: spec y plan de guardar todo`.

### Tarea 2: CRC-32 y escritor de ZIP

**Archivos:**
- Crear: `src/image/crc32.ts`, `src/image/zip.ts` y sus `.test.ts`.
- Modificar: `src/image/index.ts`.

**Interfaces:**
- `crc32(bytes: Uint8Array, previous?: number): number`: con tabla; `previous` sirve para seguir un CRC por partes.
- `interface ZipEntry { name: string; data: Blob; crc: number }`.
- `zipBlob(entries: ZipEntry[], date: Date): Blob`:
  - STORE, bit 11 para UTF-8, hora y fecha DOS;
  - las partes son cabeceras en `Uint8Array` y los `data` tal cual;
  - lanza si no hay entradas o si pasa de 4 GiB − 1 o de 65.535 entradas.

- [ ] **Paso 1: tests que fallan:**
  - `crc32`: `"123456789"` → `0xCBF43926`; vacío → `0`; por partes igual que de una vez;
  - `zipBlob`, leído con un lector mínimo del test (directorio central, cabeceras locales y datos):
    - dos entradas, una con tildes ("café-sin-fondo.png"): nombres, tamaños, CRC y datos;
    - el flag UTF-8;
    - la fecha DOS de una `Date` fija;
  - sin entradas: error.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/image/crc32 src/image/zip`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA. Además, una vez a mano, `unzip -t` sobre un ZIP que escribe el test en `node_modules/.contour-zip/`. El resultado queda en el ledger.
- [ ] **Paso 5:** commit `feat: escritor de ZIP sin compresión`.

### Tarea 3: pasos y nombres

**Archivos:**
- Crear: `src/ui/save-plan.ts` y `src/ui/save-plan.test.ts`.

**Interfaces:**
- `interface SaveItem { id: number; name: string; size: number }`.
- `type SaveStep = { kind: 'share'; ids: number[] } | { kind: 'download'; id: number } | { kind: 'zip'; ids: number[] }`.
- `planShare(items: SaveItem[], limits = { files: 10, bytes: 50 * 2 ** 20 }): SaveStep[]`: grupos en orden. Una foto con `size >= bytes` va como `download`.
- `planZip(items: SaveItem[], maxBytes = 2 ** 32 - 1): SaveStep[]`: ZIPs en orden, con un margen para las cabeceras.
- `uniqueNames(names: string[]): string[]`: ` (2)`, ` (3)`… antes de `.png`.
- `zipName(date: Date): string`: `contour-AAAA-MM-DD.zip`, con la fecha local.

- [ ] **Paso 1: tests que fallan.** Por cada función, un caso feliz, uno borde y uno negativo:
  - `planShare`:
    - 12 fotos chicas dan 10 + 2;
    - 3 de 20 MiB dan 2 + 1;
    - una foto de 60 MiB entre otras va sola como `download` y el orden se mantiene (foco de revisión 1);
    - una lista vacía da `[]`;
  - `planZip`:
    - con `maxBytes` chico se parte;
    - sin límite alcanzado, un solo paso;
    - una foto que sola pasa el límite lanza un error claro;
  - `uniqueNames`:
    - repetidos dan ` (2)` y ` (3)`;
    - sin `.png`, se agrega al final;
    - una lista vacía da `[]`;
  - `zipName`: con una fecha fija, el día local.
- [ ] **Paso 2:** `pnpm exec vitest run --project node src/ui/save-plan`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: pasos y nombres de guardar todo`.

### Tarea 4: CRC en el worker y secuencia

**Archivos:**
- Modificar:
  - `src/image/compose.worker.ts`, `compose-protocol.ts` y `composer.ts`: `Composed` suma `crc: number`.
  - `src/ui/batch.svelte.ts`: reinicio de la secuencia al cambiar el fondo o quitar.
- Crear: `src/ui/save.svelte.ts` y `src/ui/save.browser.test.ts`.
- Test: `src/image/composer.browser.test.ts` (nuevo).

**Interfaces:**
- `createSaver(batch: Batch, deps: { canShare(): boolean; share(files: File[]): Promise<void>; download(blob: Blob, name: string): void; now(): Date; lang: Lang })`. Devuelve:
  - `label: string`;
  - `enabled: boolean`;
  - `error: 'share-failed' | null`;
  - `save(): Promise<void>`, que corre el paso que toca;
  - `downloadZip()`.
- Comportamiento:
  - con fondo nuevo, una foto quitada o la secuencia terminada, `steps = null`;
  - `AbortError` no avanza;
  - otro error deja `error = 'share-failed'`;
  - cada paso terminado llama a `batch.markDownloaded(id)` por foto.

- [ ] **Paso 1: tests que fallan:**
  - `composer returns the CRC-32 of its PNG`: con el worker real; se compara con `crc32` del `arrayBuffer` del PNG;
  - `shares in groups with one tap per step`: un `share` falso; con 12 fotos, dos llamadas, la segunda con 2 archivos, y el `label` cambia;
  - `closing the share menu keeps the same step`: foco de revisión 2;
  - `a share error offers the ZIP`;
  - `a new background or a removed photo restarts the sequence`: foco de revisión 3;
  - `downloads one ZIP when sharing is not available`: nombre y tamaño;
  - `marks the saved photos as downloaded`.
- [ ] **Paso 2:** `pnpm exec vitest run --project browser src/ui/save src/image/composer`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando y `pnpm exec vitest run --project browser src`. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: secuencia de guardar todo con compartir y ZIP`.

### Tarea 5: botón en el lote y e2e

**Archivos:**
- Modificar:
  - `src/ui/BatchList.svelte` y `src/ui/App.svelte`, que crea el saver con las dependencias reales;
  - `src/ui/i18n/{es,en}.ts`.
- Test: `test/e2e/save-all.spec.ts`.

- [ ] **Paso 1: tests que fallan:**
  - escritorio: `downloads a ZIP with every ready photo`. Se lee la descarga con el lector mínimo (compartido en `test/zip-reader.ts`): nombres con un repetido y la firma PNG;
  - celular, con `share` falso en `addInitScript`:
    - `shares 12 photos in two steps`;
    - `closing the menu keeps the step`;
    - `a share error offers the ZIP`;
  - `does not warn before leaving after saving everything`;
  - `a new background restarts the sequence`;
  - axe con el botón a la vista.
- [ ] **Paso 2:** `pnpm build:e2e && pnpm exec playwright test test/e2e/save-all`. Esperado: FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** el mismo comando y la suite completa. Esperado: PASA.
- [ ] **Paso 5:** commit `feat: botón guardar todo en el lote`.

### Tarea 6: verificación
- [ ] **Paso 1:** al test del INP del lote se le suma un toque a "Guardar todo".
- [ ] **Paso 2:** `pnpm verify` con el límite de memoria.
- [ ] **Paso 3:** capturas en celular y escritorio.
- [ ] **Paso 4:** revisión final con un revisor nuevo.
- [ ] **Paso 5:** instrucciones para la prueba en el celular real. Es la sección "Prueba manual" del PR y la hace el usuario.
