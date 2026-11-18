// Report a problem (OPS-02): what a reviewer's decision on one report does, pure. A report names a
// trial and a category (no patient data, firestore.rules). The reviewer either opens a review of the
// published trial (it joins the review queue and the apps show "being checked"), or closes the
// report as resolved or dismissed.
export const PROBLEM_REPORTS = 'problemReports';

export type ReportAction = 'REVIEW' | 'RESOLVE' | 'DISMISS';
const ACTIONS: readonly ReportAction[] = ['REVIEW', 'RESOLVE', 'DISMISS'];

export interface ReportInput {
  readonly id: string;
  readonly action: ReportAction;
  readonly note?: string;
}

export type ReportInputCheck =
  { readonly ok: true; readonly input: ReportInput } | { readonly ok: false };

const ID = /^[A-Za-z0-9]{1,40}$/;

export function checkReportInput(data: unknown): ReportInputCheck {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false };
  const d = data as Record<string, unknown>;
  if (Object.keys(d).some((k) => !['id', 'action', 'note'].includes(k))) return { ok: false };
  if (typeof d.id !== 'string' || !ID.test(d.id)) return { ok: false };
  if (!ACTIONS.includes(d.action as ReportAction)) return { ok: false };
  if (d.note !== undefined && (typeof d.note !== 'string' || d.note.length > 500)) {
    return { ok: false };
  }
  return {
    ok: true,
    input: {
      id: d.id,
      action: d.action as ReportAction,
      ...(typeof d.note === 'string' && d.note.trim() !== '' ? { note: d.note.trim() } : {}),
    },
  };
}

/** A report is open until a reviewer decides (new reports have no status). */
export const isOpenReport = (status: unknown) => status === undefined || status === 'OPEN';

export type ReportPlan =
  | { readonly kind: 'GONE' }
  | { readonly kind: 'NOT_PUBLISHED' }
  | { readonly kind: 'CLOSE'; readonly status: 'RESOLVED' | 'DISMISSED' }
  /** `createItem` is false when the trial is already in the review queue. */
  | { readonly kind: 'REVIEW'; readonly createItem: boolean };

export function planReport(
  action: ReportAction,
  report: { status?: unknown } | undefined,
  trial: { status?: unknown } | undefined,
  openReview: boolean,
): ReportPlan {
  if (report === undefined || !isOpenReport(report.status)) return { kind: 'GONE' };
  if (action === 'RESOLVE') return { kind: 'CLOSE', status: 'RESOLVED' };
  if (action === 'DISMISS') return { kind: 'CLOSE', status: 'DISMISSED' };
  if (trial?.status !== 'PUBLISHED') return { kind: 'NOT_PUBLISHED' };
  return { kind: 'REVIEW', createItem: !openReview };
}
