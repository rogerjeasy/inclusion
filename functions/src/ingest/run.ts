// One ingestion run: page through the registry for each cancer, project and scope every study,
// hash, plan against what Firestore holds, apply, and record a content-free report.
import {
  CANCERS,
  classifyScope,
  parsePage,
  projectStudy,
  recordHash,
  sourceHash,
  studiesUrl,
} from '@inclusion/trials';
import { HttpError } from './http.js';
import {
  planIngest,
  type IngestPlan,
  type OutOfScopeCounts,
  type PlanCounts,
  type PreviousEntry,
  type SeenStudy,
} from './plan.js';

export interface RegistryStore {
  loadIndex(): Promise<Map<string, PreviousEntry>>;
  apply(plan: IngestPlan, at: Date): Promise<void>;
  recordRun(report: IngestReport): Promise<void>;
}

export interface IngestDeps {
  readonly fetchJson: (url: string) => Promise<unknown>;
  readonly store: RegistryStore;
  readonly now: () => Date;
  /** Safety stop per cancer; the version 1 scope is a few thousand studies (about 15 pages). */
  readonly maxPagesPerCancer?: number;
}

export interface IngestReport {
  readonly runId: string;
  readonly startedAt: Date;
  readonly finishedAt: Date;
  readonly complete: boolean;
  readonly pages: number;
  readonly fetched: number;
  readonly invalid: number;
  readonly outOfScope: OutOfScopeCounts;
  readonly counts: PlanCounts;
  readonly enqueued: number;
  readonly withdrawalsSkipped: string | null;
  /** Error codes only (for example HTTP_503 on BREAST), never payloads. */
  readonly errors: readonly string[];
}

export const MAX_PAGES_PER_CANCER = 100;

export async function runIngest(deps: IngestDeps): Promise<IngestReport> {
  const startedAt = deps.now();
  const maxPages = deps.maxPagesPerCancer ?? MAX_PAGES_PER_CANCER;
  const seen = new Map<string, SeenStudy>();
  const outOfScope: OutOfScopeCounts = {};
  const errors: string[] = [];
  let pages = 0;
  let fetched = 0;
  let invalid = 0;
  let complete = true;

  const previous = await deps.store.loadIndex();

  for (const cancer of CANCERS) {
    let token: string | undefined;
    for (let n = 0; ; n++) {
      if (n === maxPages) {
        complete = false;
        errors.push(`MAX_PAGES:${cancer}`);
        break;
      }
      let page;
      try {
        page = parsePage(await deps.fetchJson(studiesUrl(cancer, token)));
      } catch (e) {
        complete = false;
        errors.push(`${errorCode(e)}:${cancer}`);
        break;
      }
      pages++;
      for (const raw of page.studies) {
        fetched++;
        const study = projectStudy(raw);
        if (study === undefined) {
          invalid++;
          continue;
        }
        if (seen.has(study.nctId)) continue; // returned by both cancer queries
        const scope = classifyScope(study);
        if (!scope.inScope) {
          for (const r of scope.reasons) outOfScope[r] = (outOfScope[r] ?? 0) + 1;
          continue;
        }
        seen.set(study.nctId, {
          study,
          cancers: scope.cancers,
          sourceHash: await sourceHash(study),
          recordHash: await recordHash(study),
        });
      }
      token = page.nextPageToken;
      if (token === undefined) break;
    }
  }

  const plan = planIngest(previous, [...seen.values()], complete);
  await deps.store.apply(plan, startedAt);

  const finishedAt = deps.now();
  const report: IngestReport = {
    runId: startedAt.toISOString().replace(/[:.]/g, '-'),
    startedAt,
    finishedAt,
    complete,
    pages,
    fetched,
    invalid,
    outOfScope,
    counts: plan.counts,
    enqueued: plan.enqueue.length,
    withdrawalsSkipped: plan.withdrawalsSkipped ?? null,
    errors,
  };
  await deps.store.recordRun(report);
  return report;
}

function errorCode(e: unknown): string {
  if (e instanceof HttpError) return e.code;
  if (e instanceof Error && e.message === 'CTGOV_BAD_PAGE') return 'CTGOV_BAD_PAGE';
  return 'UNEXPECTED';
}
