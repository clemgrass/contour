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
