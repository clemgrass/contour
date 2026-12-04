// El evento con que Chrome deja instalar Contour (#72,
// docs/specs/2026-12-03-instalar.md, "Android"). Se escucha desde `main.ts`
// y `privacy-main.ts`, antes de montar, porque puede llegar antes. Siempre se cancela: así
// Chrome no muestra su propia barrita, y la única oferta es la de Contour,
// después de "Guardar". Sin runas: la app se suscribe.

export type PromptOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface InstallPrompt {
  readonly ready: boolean;
  readonly installed: boolean;
  subscribe(listener: () => void): () => void;
  prompt(): Promise<PromptOutcome>;
}

// Lo que Chrome agrega al evento. No está en los tipos del DOM.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let current: InstallPrompt | null = null;

export function captureInstallPrompt(target: EventTarget): InstallPrompt {
  let deferred: BeforeInstallPromptEvent | null = null;
  let installed = false;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  target.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    notify();
  });
  target.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    notify();
  });

  const capture: InstallPrompt = {
    get ready() {
      return deferred !== null;
    },
    get installed() {
      return installed;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async prompt() {
      const event = deferred;
      if (!event) return 'unavailable';
      // El evento sirve una sola vez: se descarta antes de esperar.
      deferred = null;
      notify();
      try {
        await event.prompt();
        return (await event.userChoice).outcome;
      } catch {
        return 'unavailable';
      }
    },
  };
  current = capture;
  return capture;
}

// La captura de `main.ts`; null en el prerender.
export function installPrompt(): InstallPrompt | null {
  return current;
}
