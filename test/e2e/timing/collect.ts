import type { Page } from '@playwright/test';
import type { EventSample, FrameSample } from './inp.ts';

// Recoge los eventos (Event Timing) y los cuadros largos (Long Animation
// Frames) de la página, desde antes de cargarla (#69).

interface Collected {
  samples: EventSample[];
  frames: FrameSample[];
  loaf: boolean;
}

// Se llama antes de `page.goto`.
export async function collectTimings(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const collected: Collected = {
      samples: [],
      frames: [],
      loaf: PerformanceObserver.supportedEntryTypes.includes(
        'long-animation-frame',
      ),
    };
    Object.assign(window, { __timings: collected });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        const target = entry.target as HTMLElement | null;
        collected.samples.push({
          name: entry.name,
          duration: entry.duration,
          interactionId: entry.interactionId,
          startTime: entry.startTime,
          processingStart: entry.processingStart,
          processingEnd: entry.processingEnd,
          target: `${target?.tagName ?? '-'}:${(target?.textContent ?? '').trim().slice(0, 24)}`,
        });
      }
      // `durationThreshold` es de Event Timing y no está en los tipos de TS.
    }).observe({
      type: 'event',
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
    if (collected.loaf) {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          collected.frames.push({
            startTime: entry.startTime,
            duration: entry.duration,
          });
        }
      }).observe({ type: 'long-animation-frame', buffered: true });
    }
  });
}

// Lo recogido hasta ahora. Falla si el navegador no tiene Long Animation
// Frames: sin ellos no se mide el estilo ni el layout del cuadro.
export async function readTimings(
  page: Page,
): Promise<{ samples: EventSample[]; frames: FrameSample[] }> {
  const collected = await page.evaluate(
    () => (window as unknown as { __timings: Collected }).__timings,
  );
  if (!collected.loaf) {
    throw new Error('Este navegador no tiene Long Animation Frames');
  }
  return { samples: collected.samples, frames: collected.frames };
}
