import { CSP_PROBE, REPORTS_PATH } from '../../scripts/headers.ts';

// Lee los reportes de CSP que juntó `vite preview` (scripts/headers.ts). Ven
// también las violaciones dentro de los workers, que el detector del
// documento (csp.ts) no alcanza.

export interface CspReport {
  'blocked-uri'?: string;
  'violated-directive'?: string;
  'effective-directive'?: string;
  'document-uri'?: string;
  'source-file'?: string;
}

export { CSP_PROBE };

export async function readCspReports(baseURL: string): Promise<CspReport[]> {
  const response = await fetch(new URL(REPORTS_PATH, baseURL));
  return (await response.json()) as CspReport[];
}

// Las pruebas negativas (esta y csp-detector.spec.ts) violan la CSP a
// propósito, siempre hacia `example.invalid`, que nunca resuelve.
export const isProbe = (report: CspReport) =>
  (report['blocked-uri'] ?? '').startsWith('https://example.invalid/');
