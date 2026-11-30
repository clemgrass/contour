import { isProbe, readCspReports } from './csp-reports.ts';

// Al final de la suite: cualquier violación de CSP en una página o en un
// worker, de los dos builds, hace fallar la corrida (ADR 0010; spec del #50).
const SERVERS = ['http://localhost:4173', 'http://localhost:4174'];

export default async function globalTeardown() {
  // Los reportes llegan solos, por la red: un segundo deja llegar los de una
  // violación del último test.
  await new Promise((done) => setTimeout(done, 1000));
  const problems: string[] = [];
  for (const server of SERVERS) {
    const reports = await readCspReports(server);
    for (const report of reports.filter((report) => !isProbe(report))) {
      problems.push(`${server}: ${JSON.stringify(report)}`);
    }
  }
  if (problems.length > 0) {
    throw new Error(`Violaciones de CSP:\n${problems.join('\n')}`);
  }
}
