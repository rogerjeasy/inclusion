// Model Report Card (OPS-03, contract C6): how often each judge backend agreed with expert labels
// on the published benchmark, written by the evaluation harness to eval/results/report-card.json
// and shipped in the app at build time. Only measured rows carry numbers; a row the harness has
// not measured says so, and nothing here ever invents a number.

export const REPORT_BACKENDS = [
  'gemini-nano-web',
  'gemini-nano-android',
  'apple-foundation-models',
  'cloud-judge',
  'rules-only',
] as const;
export type ReportBackend = (typeof REPORT_BACKENDS)[number];

export type ReportRow =
  | {
      readonly backend: ReportBackend;
      readonly model: string;
      readonly status: 'measured';
      readonly agreement: number;
      readonly unsafeErrorRate: number;
      readonly unknownRate: number;
      readonly n: number;
      readonly measuredAt: string;
      readonly note?: string;
    }
  | {
      readonly backend: ReportBackend;
      readonly model: string;
      readonly status: 'not-measured';
      readonly note?: string;
    };

export interface ReportCard {
  readonly generatedAt: string;
  readonly benchmark: string;
  readonly benchmarkSize: number;
  readonly rows: readonly ReportRow[];
}

const rate = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const text = (v: unknown, max = 200): string | undefined =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : undefined;

/**
 * Narrows the harness's file. A row claiming "measured" without every number in range is shown
 * as not measured: a malformed number is never displayed. Rows keep the backend order above.
 */
export function parseReportCard(json: unknown): ReportCard | null {
  if (typeof json !== 'object' || json === null) return null;
  const c = json as Record<string, unknown>;
  const benchmark = text(c.benchmark, 64);
  if (!benchmark || !Array.isArray(c.rows)) return null;
  const rows: ReportRow[] = [];
  for (const backend of REPORT_BACKENDS) {
    const raw = c.rows.find(
      (r): r is Record<string, unknown> =>
        typeof r === 'object' && r !== null && (r as { backend?: unknown }).backend === backend,
    );
    if (!raw) continue;
    const model = text(raw.model, 80) ?? backend;
    const note = text(raw.note, 300);
    const n = raw.n;
    const measuredAt = text(raw.measuredAt, 40);
    if (
      raw.status === 'measured' &&
      rate(raw.agreement) &&
      rate(raw.unsafeErrorRate) &&
      rate(raw.unknownRate) &&
      typeof n === 'number' &&
      Number.isInteger(n) &&
      n > 0 &&
      measuredAt !== undefined &&
      !Number.isNaN(Date.parse(measuredAt))
    ) {
      rows.push({
        backend,
        model,
        status: 'measured',
        agreement: raw.agreement,
        unsafeErrorRate: raw.unsafeErrorRate,
        unknownRate: raw.unknownRate,
        n,
        measuredAt,
        ...(note !== undefined && { note }),
      });
    } else {
      rows.push({ backend, model, status: 'not-measured', ...(note !== undefined && { note }) });
    }
  }
  const size = c.benchmarkSize;
  return {
    generatedAt: text(c.generatedAt, 40) ?? '',
    benchmark,
    benchmarkSize: typeof size === 'number' && Number.isInteger(size) && size > 0 ? size : 0,
    rows,
  };
}

/** The web's own row: Gemini Nano in Chrome. */
export const WEB_BACKEND: ReportBackend = 'gemini-nano-web';
