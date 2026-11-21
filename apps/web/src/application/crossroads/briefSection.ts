// The "Keep-doors-open brief": the Crossroads table as a section of the Oncologist Brief (printed,
// as a PDF, and through the encrypted share link). A snapshot of what the simulator computed, for
// a conversation with the oncologist. It never names a preferred path.
import type { CrossroadsPathKind } from '../../domain';
import type { ComparisonTable } from './table';

export interface KeepDoorsOpenPath {
  readonly letter: string;
  readonly kind: CrossroadsPathKind;
  /** The drug the patient named, the class, or the trial's NCT ID; null for waiting. */
  readonly label: string | null;
  readonly therapyClass: string | null;
  readonly nctId: string | null;
  readonly startDate: string | null;
  readonly stopDate: string | null;
  /** Trials open today, without the path's own trial. */
  readonly openNow: number;
  readonly closed: readonly { readonly nctId: string; readonly spans: readonly string[] }[];
  readonly stillOpen: readonly string[];
  readonly opened: readonly string[];
  readonly opensOn: readonly { readonly nctId: string; readonly date: string }[];
  readonly km: number | null;
  readonly monthlyMinutes: number | null;
}

export interface KeepDoorsOpenBrief {
  readonly createdAt: string;
  readonly stopAfterMonths: number;
  readonly openNow: number;
  readonly paths: readonly KeepDoorsOpenPath[];
}

const MAX_LIST = 20;

export function keepDoorsOpen(table: ComparisonTable, createdAt: string): KeepDoorsOpenBrief {
  return {
    createdAt,
    stopAfterMonths: table.stopAfterMonths,
    openNow: table.openNow,
    paths: table.columns
      .filter((c) => c.status === 'OK')
      .map((c) => ({
        letter: c.letter,
        kind: c.kind,
        label: c.label,
        therapyClass: c.therapyClass,
        nctId: c.nctId,
        startDate: c.outcome.startDate,
        stopDate: c.outcome.stopDate,
        openNow: c.outcome.openNow.length,
        closed: c.closed
          .slice(0, MAX_LIST)
          .map((d) => ({ nctId: d.nctId, spans: d.spans.slice(0, 3) })),
        stillOpen: c.stillOpen.slice(0, MAX_LIST).map((d) => d.nctId),
        opened: c.opened.slice(0, MAX_LIST).map((d) => d.nctId),
        opensOn: c.opensOn.slice(0, MAX_LIST).map((d) => ({ nctId: d.nctId, date: d.date })),
        km: c.outcome.travel ? Math.round(c.outcome.travel.km) : null,
        monthlyMinutes: c.outcome.travel?.monthlyMinutes ?? null,
      })),
  };
}

// ---------- reading one back (the vault copy, or a decrypted brief: trust nothing) ----------

const KINDS: readonly string[] = ['THERAPY', 'TRIAL', 'TRIAL_ON_DATE', 'WATCH'];
const str = (v: unknown, max = 200): string | null =>
  typeof v === 'string' ? v.slice(0, max) : null;
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const strings = (v: unknown): string[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is string => typeof x === 'string')
        .slice(0, MAX_LIST)
        .map((s) => s.slice(0, 400))
    : [];

function parsePath(raw: unknown): KeepDoorsOpenPath | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const letter = str(r.letter, 2);
  if (!letter || typeof r.kind !== 'string' || !KINDS.includes(r.kind)) return null;
  const list = <T>(v: unknown, f: (x: Record<string, unknown>) => T | null): T[] =>
    Array.isArray(v)
      ? v
          .map((x) =>
            typeof x === 'object' && x !== null ? f(x as Record<string, unknown>) : null,
          )
          .filter((x): x is T => x !== null)
          .slice(0, MAX_LIST)
      : [];
  return {
    letter,
    kind: r.kind as CrossroadsPathKind,
    label: str(r.label, 80),
    therapyClass: str(r.therapyClass, 40),
    nctId: str(r.nctId, 20),
    startDate: str(r.startDate, 10),
    stopDate: str(r.stopDate, 10),
    openNow: num(r.openNow) ?? 0,
    closed: list(r.closed, (x) => {
      const id = str(x.nctId, 20);
      return id ? { nctId: id, spans: strings(x.spans).slice(0, 3) } : null;
    }),
    stillOpen: strings(r.stillOpen),
    opened: strings(r.opened),
    opensOn: list(r.opensOn, (x) => {
      const id = str(x.nctId, 20);
      const date = str(x.date, 10);
      return id && date ? { nctId: id, date } : null;
    }),
    km: num(r.km),
    monthlyMinutes: num(r.monthlyMinutes),
  };
}

export function parseKeepDoorsOpen(raw: unknown): KeepDoorsOpenBrief | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.paths)) return null;
  const paths = r.paths
    .map(parsePath)
    .filter((p): p is KeepDoorsOpenPath => p !== null)
    .slice(0, 4);
  if (paths.length === 0) return null;
  return {
    createdAt: str(r.createdAt, 40) ?? '',
    stopAfterMonths: num(r.stopAfterMonths) ?? 6,
    openNow: num(r.openNow) ?? 0,
    paths,
  };
}
