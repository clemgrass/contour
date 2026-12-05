// La cuenta del INP para los tests de tiempos (ADR 0011). Pura, para
// probarla en Node (test/inp.test.ts).

// Lo que se guarda de cada PerformanceEventTiming, en milisegundos.
export interface EventSample {
  name: string;
  duration: number;
  // 0 si el evento no es parte de una interacción (pasar el puntero).
  interactionId: number;
  startTime: number;
  processingStart: number;
  processingEnd: number;
  // El elemento y el comienzo de su texto, para saber qué se tocó.
  target: string;
}

// El evento más lento de una interacción (clic, toque, tecla). Pasar el
// puntero no es una interacción (`interactionId` 0) y el INP no lo cuenta.
export function worstInteraction(samples: EventSample[]): EventSample | null {
  let worst: EventSample | null = null;
  for (const sample of samples) {
    if (sample.interactionId === 0) continue;
    if (!worst || sample.duration > worst.duration) worst = sample;
  }
  return worst;
}

// Dónde se fue el tiempo: esperando el hilo principal, en el código de la
// app o hasta pintar el cuadro.
export function breakdown(sample: EventSample): string {
  const wait = Math.round(sample.processingStart - sample.startTime);
  const run = Math.round(sample.processingEnd - sample.processingStart);
  const paint = Math.round(
    sample.startTime + sample.duration - sample.processingEnd,
  );
  return `${sample.name} ${Math.round(sample.duration)} ms en ${sample.target}: espera ${wait}, proceso ${run}, presentación ${paint}`;
}

// Un Long Animation Frame (más de 50 ms): el trabajo del hilo principal de
// un cuadro, con script, estilo y layout, sin raster ni composición.
export interface FrameSample {
  startTime: number;
  duration: number;
}

// Del toque al fin del trabajo del hilo principal en su cuadro (#69): el
// final del LoAF que contiene `processingEnd` o, si no hay, `processingEnd`
// (un cuadro sin LoAF dura menos de 50 ms). Deja fuera el raster y la
// composición, que en Chromium headless se comparten con otros navegadores.
export function mainThreadLatency(
  sample: EventSample,
  frames: FrameSample[],
): number {
  const frame = frames.find(
    (f) =>
      f.startTime <= sample.processingEnd &&
      sample.processingEnd <= f.startTime + f.duration,
  );
  const end = frame ? frame.startTime + frame.duration : sample.processingEnd;
  return end - sample.startTime;
}

// La interacción con más tiempo de hilo principal.
export function worstMainThread(
  samples: EventSample[],
  frames: FrameSample[],
): { sample: EventSample; latency: number } | null {
  let worst: { sample: EventSample; latency: number } | null = null;
  for (const sample of samples) {
    if (sample.interactionId === 0) continue;
    const latency = mainThreadLatency(sample, frames);
    if (!worst || latency > worst.latency) worst = { sample, latency };
  }
  return worst;
}
