// Drift reports (OPS-07) as checkDrift writes them (`driftReports/day-{day}`), read defensively. Pure.

export interface DriftChange {
  readonly criterionId: string;
  readonly kind: string;
  readonly rule?: string;
  readonly before?: string;
  readonly after?: string;
}

export interface DriftItem {
  readonly nctId: string;
  readonly stale: boolean;
  readonly agreement?: number;
  readonly drifted: boolean;
  readonly changeCount: number;
  readonly changes: readonly DriftChange[];
  readonly compilerVersion?: string;
  readonly model?: string;
}

export interface DriftReport {
  readonly day: string;
  readonly sampled: number;
  readonly checked: number;
  readonly drifted: number;
  readonly stale: number;
  readonly invalid: number;
  /** Mean hard-rule agreement over the checked trials; undefined before the first check. */
  readonly meanAgreement?: number;
  /** Drifted trials first, then by NCT ID. */
  readonly items: readonly DriftItem[];
}

type Doc = Readonly<Record<string, unknown>>;
const obj = (v: unknown): Doc =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Doc) : {};
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function change(v: unknown): DriftChange | undefined {
  const c = obj(v);
  const criterionId = str(c.criterionId);
  const kind = str(c.kind);
  if (criterionId === undefined || kind === undefined) return undefined;
  const rule = str(c.rule);
  const before = str(c.before);
  const after = str(c.after);
  return {
    criterionId,
    kind,
    ...(rule === undefined ? {} : { rule }),
    ...(before === undefined ? {} : { before }),
    ...(after === undefined ? {} : { after }),
  };
}

function item(nctId: string, v: unknown): DriftItem {
  const d = obj(v);
  const changes = Array.isArray(d.changes)
    ? d.changes.map(change).filter((c): c is DriftChange => c !== undefined)
    : [];
  const compilerVersion = str(d.compilerVersion);
  const model = str(d.model);
  return {
    nctId,
    stale: d.stale === true,
    ...(typeof d.agreement === 'number' ? { agreement: d.agreement } : {}),
    drifted: d.drifted === true,
    changeCount: num(d.changeCount),
    changes,
    ...(compilerVersion === undefined ? {} : { compilerVersion }),
    ...(model === undefined ? {} : { model }),
  };
}

export function driftReportFrom(d: Doc): DriftReport | undefined {
  const day = str(d.day);
  if (day === undefined) return undefined;
  const checked = num(d.checked);
  const items = Object.entries(obj(d.items))
    .map(([id, v]) => item(id, v))
    .sort((a, b) => Number(b.drifted) - Number(a.drifted) || a.nctId.localeCompare(b.nctId));
  return {
    day,
    sampled: num(d.sampled),
    checked,
    drifted: num(d.drifted),
    stale: num(d.stale),
    invalid: num(d.invalid),
    ...(checked > 0 ? { meanAgreement: num(d.agreementSum) / checked } : {}),
    items,
  };
}
