import type { Page } from '@playwright/test';

// Chromium headless en Linux no tiene Web Share: en el celular se instala un
// navigator.share falso que anota cada llamada y puede fallar a pedido. Lo
// usan "Guardar todo" y "Guardar PNG" de una foto.

export async function installFakeShare(page: Page) {
  await page.addInitScript(() => {
    const state = { calls: [] as string[][], failWith: null as string | null };
    Object.assign(window, { shareState: state });
    Object.assign(navigator, {
      canShare: () => true,
      share: (data: { files: File[] }) => {
        state.calls.push(data.files.map((file) => file.name));
        const failure = state.failWith;
        state.failWith = null;
        return failure
          ? Promise.reject(new DOMException('fake', failure))
          : Promise.resolve();
      },
    });
  });
}

export type ShareState = { calls: string[][]; failWith: string | null };
export const shareCalls = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { shareState: ShareState }).shareState.calls,
  );
export const failNextShare = (page: Page, name: string) =>
  page.evaluate((failure) => {
    (window as unknown as { shareState: ShareState }).shareState.failWith =
      failure;
  }, name);

export async function closeAndCollectDialogs(page: Page) {
  const dialogs: string[] = [];
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.type());
    void dialog.accept();
  });
  const closed = page.waitForEvent('close');
  await page.close({ runBeforeUnload: true });
  await closed;
  return dialogs;
}
