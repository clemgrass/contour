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
    const addEvents = (entries: PerformanceEntryList) => {
      for (const entry of entries as PerformanceEventTiming[]) {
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
    };
    const addFrames = (entries: PerformanceEntryList) => {
      for (const entry of entries) {
        collected.frames.push({
          startTime: entry.startTime,
          duration: entry.duration,
        });
      }
    };
    const events = new PerformanceObserver((list) => {
      addEvents(list.getEntries());
    });
    // `durationThreshold` es de Event Timing y no está en los tipos de TS.
    events.observe({
      type: 'event',
      buffered: true,
      durationThreshold: 16,
    } as PerformanceObserverInit);
    const longFrames = new PerformanceObserver((list) => {
      addFrames(list.getEntries());
    });
    if (collected.loaf) {
      longFrames.observe({ type: 'long-animation-frame', buffered: true });
    }
    // El navegador informa los eventos y los cuadros largos después de pintar
    // el cuadro, y los entrega a los observers en una tarea aparte. Antes de
    // leer: dos cuadros pintados, una tarea más, y lo que los observers aún no
    // entregaron.
    const settle = () =>
      new Promise<Collected>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            setTimeout(() => {
              addEvents(events.takeRecords());
              addFrames(longFrames.takeRecords());
              resolve(collected);
            }),
          ),
        );
      });
    Object.assign(window, { __timings: settle });
  });
}

// Lo recogido hasta el último cuadro pintado. Falla si el navegador no tiene Long Animation
// Frames: sin ellos no se mide el estilo ni el layout del cuadro.
export async function readTimings(
  page: Page,
): Promise<{ samples: EventSample[]; frames: FrameSample[] }> {
  const collected = await page.evaluate(() =>
    (window as unknown as { __timings: () => Promise<Collected> }).__timings(),
  );
  if (!collected.loaf) {
    throw new Error('Este navegador no tiene Long Animation Frames');
  }
  return { samples: collected.samples, frames: collected.frames };
}
