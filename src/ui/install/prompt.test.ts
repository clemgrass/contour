import { describe, expect, it, vi } from 'vitest';
import { captureInstallPrompt, installPrompt } from './prompt';

// El evento con que Chrome deja instalar (#72, docs/specs/2026-12-03-instalar.md,
// "Android"). Se cancela siempre y se guarda para el botón "Instalar".

type Outcome = 'accepted' | 'dismissed';

// Un `beforeinstallprompt` como el de Chrome: `prompt()` abre el diálogo y
// `userChoice` dice qué eligió la persona.
function promptEvent(outcome: Outcome = 'accepted') {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = vi.fn(() => Promise.resolve());
  Object.assign(event, {
    prompt,
    userChoice: Promise.resolve({ outcome, platform: 'web' }),
  });
  return { event, prompt };
}

describe('captureInstallPrompt', () => {
  it('cancels the event so Chrome shows nothing of its own', () => {
    const target = new EventTarget();
    captureInstallPrompt(target);
    const { event } = promptEvent();
    target.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('is ready once the event arrives, and tells who listens', () => {
    const target = new EventTarget();
    const capture = captureInstallPrompt(target);
    const listener = vi.fn();
    capture.subscribe(listener);
    expect(capture.ready).toBe(false);
    target.dispatchEvent(promptEvent().event);
    expect(capture.ready).toBe(true);
    expect(listener).toHaveBeenCalled();
  });

  it.each(['accepted', 'dismissed'] as const)(
    'prompts once and returns %s',
    async (outcome) => {
      const target = new EventTarget();
      const capture = captureInstallPrompt(target);
      const { event, prompt } = promptEvent(outcome);
      target.dispatchEvent(event);
      expect(await capture.prompt()).toBe(outcome);
      expect(prompt).toHaveBeenCalledTimes(1);
      expect(capture.ready).toBe(false);
    },
  );

  // El evento sirve una sola vez: un doble clic en "Instalar" no lanza.
  it('is unavailable the second time', async () => {
    const target = new EventTarget();
    const capture = captureInstallPrompt(target);
    const { event, prompt } = promptEvent();
    target.dispatchEvent(event);
    const [first, second] = await Promise.all([
      capture.prompt(),
      capture.prompt(),
    ]);
    expect([first, second]).toEqual(['accepted', 'unavailable']);
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it('is unavailable before the event', async () => {
    const capture = captureInstallPrompt(new EventTarget());
    expect(await capture.prompt()).toBe('unavailable');
  });

  it('is unavailable when the prompt throws', async () => {
    const target = new EventTarget();
    const capture = captureInstallPrompt(target);
    const { event, prompt } = promptEvent();
    prompt.mockRejectedValueOnce(
      new DOMException('ya usado', 'InvalidStateError'),
    );
    target.dispatchEvent(event);
    expect(await capture.prompt()).toBe('unavailable');
  });

  it('knows when the app gets installed', () => {
    const target = new EventTarget();
    const capture = captureInstallPrompt(target);
    const listener = vi.fn();
    target.dispatchEvent(promptEvent().event);
    capture.subscribe(listener);
    target.dispatchEvent(new Event('appinstalled'));
    expect(capture.installed).toBe(true);
    expect(capture.ready).toBe(false);
    expect(listener).toHaveBeenCalled();
  });

  it('stops telling after unsubscribing', () => {
    const target = new EventTarget();
    const capture = captureInstallPrompt(target);
    const listener = vi.fn();
    capture.subscribe(listener)();
    target.dispatchEvent(promptEvent().event);
    expect(listener).not.toHaveBeenCalled();
  });

  it('keeps the last capture for the app', () => {
    const capture = captureInstallPrompt(new EventTarget());
    expect(installPrompt()).toBe(capture);
  });
});
