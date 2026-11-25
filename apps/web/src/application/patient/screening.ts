// Screening orchestrator (architecture §9.3, §10.4; MAT-01/02/03/13, UX-02). Rules first, over every
// trial. Then the soft questions of the shortlist go to the judge, at most 5 per call, built only
// from the de-identified summary. Every reply passes the fail-closed validator; verdicts are
// checkpointed after each batch, so a paused or closed tab resumes where it left off. Finally the
// trials are screened again with the new verdicts. Before any of that, the soft questions rules can
// settle (ECOG, lab thresholds, age; domain/engine/settle.ts) are answered without a model.
import {
  applyAudit,
  auditTargets,
  mergeVerdicts,
  readAuditReply,
  planJudging,
  type DeidentifiedSummary,
  type JudgeBatch,
  type JudgeQuestion,
  type ValidatedVerdict,
  screenIncremental,
  settleQuestions,
  summarize,
  validateJudgeReply,
  type CriteriaProgram,
  type Facts,
  type LocationProfile,
  type ScreeningResults,
  type Verdicts,
} from '../../domain';
import type {
  InferenceSource,
  JudgePort,
  PrivacyMode,
  VerdictSource,
  VerdictSources,
} from './ports';

/**
 * Hybrid retry: with the cloud backup on, a question a device answered badly goes to the cloud.
 * Badly means the fail-closed validator rejected the answer, or the model said Unknown although
 * every fact the question needs is known (the cloud model may still settle it).
 */
export function needsCloudRetry(
  v: ValidatedVerdict | undefined,
  q: JudgeQuestion,
  summary: DeidentifiedSummary,
): boolean {
  if (v === undefined) return true;
  if (v.reason === 'ACCEPTED') return false;
  if (v.reason !== 'MODEL_UNKNOWN') return true;
  if (q.facts.length === 0) return false;
  const known = new Set(summary.lines.filter((l) => !l.unknown).map((l) => l.factId));
  return q.facts.every((f) => known.has(f));
}

export interface ScreeningStats {
  readonly trials: number;
  readonly excluded: number;
  readonly shortlisted: number;
  readonly questions: number;
  readonly judgedOnDevice: number;
  readonly judgedInCloud: number;
  /** Of judgedInCloud: questions a device answered badly, asked again in the cloud. */
  readonly retriedInCloud?: number;
  /** On-device audit: definite device answers asked again on the device. */
  readonly audited?: number;
  /** Of audited: answers the audit did not confirm, turned into Unknown (or retried in the cloud). */
  readonly auditDropped?: number;
  /** Hearth: questions answered on a trusted family device (end to end encrypted). */
  readonly judgedOnFamily?: number;
  /** Answers the validator turned into Unknown, or that the model could not answer. */
  readonly unknown: number;
  /** The judge was not available (no on-device model and no cloud backup). */
  readonly rulesOnly: boolean;
  /** Soft questions answered by rules before any model call (never sent to a judge). */
  readonly settledByRules: number;
  /** The shortlisted trials' questions still unanswered or Unknown at the end. */
  readonly openQuestions?: number;
  /** Demo only: questions answered in advance by the demo pack (no model call at all). */
  readonly prepared?: number;
  /** Demo only: no pack is published for this trial list yet (as opposed to edited facts). */
  readonly packMissing?: boolean;
}

export type ScreeningEvent =
  | { readonly phase: 'RULES'; readonly trials: number; readonly shortlisted: number }
  | {
      readonly phase: 'JUDGE';
      readonly done: number;
      readonly total: number;
      readonly source: InferenceSource | null;
    }
  | { readonly phase: 'DONE'; readonly stats: ScreeningStats };

export interface ScreeningInput {
  readonly facts: Facts;
  readonly programs: readonly CriteriaProgram[];
  readonly profile: LocationProfile | null;
  readonly verdicts: Verdicts;
  readonly now: string;
  readonly mode: PrivacyMode;
  readonly judge: JudgePort;
  readonly signal?: AbortSignal;
  readonly onEvent?: (e: ScreeningEvent) => void;
  /** Persists verdicts after every batch (MAT-13). */
  readonly onCheckpoint?: (verdicts: Verdicts) => void | Promise<void>;
  /** Shortlist rounds (a newly settled trial can move another one into the shortlist). */
  readonly rounds?: number;
  readonly batchSize?: number;
  /** Remote Config `shortlist_size`. */
  readonly shortlistSize?: number;
}

export interface ScreeningOutput {
  readonly results: ScreeningResults;
  readonly verdicts: Verdicts;
  readonly stats: ScreeningStats;
  /** Where each verdict this run added came from. */
  readonly sources: VerdictSources;
  /** The qhashes this screening settled by rules, sorted (their verdicts are in `verdicts`). */
  readonly settledByRules: readonly string[];
}

export async function runScreening(input: ScreeningInput): Promise<ScreeningOutput> {
  const base = {
    facts: input.facts,
    trials: input.programs,
    profile: input.profile,
    now: input.now,
    ...(input.shortlistSize !== undefined && { config: { shortlistSize: input.shortlistSize } }),
  };
  // Rules first: settled questions never reach a model. A rule's answer replaces only a cached
  // Unknown (a model that couldn't tell), never a cached Applies or Does not apply.
  const settled = settleQuestions(input.programs, input.facts, input.verdicts, input.now);
  const settledByRules = Object.keys(settled).sort();
  let verdicts: Verdicts = { ...input.verdicts, ...settled };
  // MAT-11: after each round only the trials whose questions got a verdict are checked again.
  let inc = screenIncremental(null, { ...base, verdicts });
  let results = inc.results;
  input.onEvent?.({
    phase: 'RULES',
    trials: input.programs.length,
    shortlisted: results.shortlist.length,
  });

  const summary = summarize(input.facts, input.now);
  let questions = 0;
  let onDevice = 0;
  let inCloud = 0;
  let onFamily = 0;
  let unknown = 0;
  let retried = 0;
  let audited = 0;
  let auditDropped = 0;
  let rulesOnly = false;
  const sources: Record<string, VerdictSource> = {};
  for (const q of settledByRules) sources[q] = 'RULES';
  const record = (validated: readonly ValidatedVerdict[], from: VerdictSource) => {
    for (const v of validated) if (v.cacheable) sources[v.qhash] = from;
  };

  for (let round = 0; round < (input.rounds ?? 2) && !rulesOnly; round++) {
    const batches = planJudging(
      results,
      input.programs,
      verdicts,
      input.batchSize !== undefined ? { batchSize: input.batchSize } : {},
    );
    if (batches.length === 0) break;
    const total = batches.reduce((n, b) => n + b.questions.length, 0);
    let done = 0;
    for (const batch of batches) {
      if (input.signal?.aborted) break;
      const r = await input.judge.judge(summary, batch, input.mode);
      const { reply, source } = r;
      if (
        reply.kind === 'ERROR' &&
        source === null &&
        done === 0 &&
        questions === 0 &&
        reply.error === 'SDK'
      ) {
        // No model here at all: rules-only screening. Unjudged questions stay "not yet checked".
        rulesOnly = true;
        break;
      }
      let validated = validateJudgeReply(reply, batch, summary);
      const viaFamily = r.rung === 'FAMILY_DEVICE';
      // On-device audit: every definite answer a device gave is asked again, one at a time, with
      // the stricter audit prompt; it stays only if both readings agree (fail closed). This
      // device asks its own model; a family device that ran the audit sent its second readings
      // with its answers (a definite answer it sent no reading for becomes Unknown).
      const audit = input.judge.audit?.bind(input.judge);
      const familyAudits = viaFamily && reply.kind !== 'ERROR' ? r.audits : undefined;
      const secondReading = familyAudits
        ? async (q: JudgeQuestion) => {
            const a = familyAudits[q.qhash];
            return a ? readAuditReply(a) : null;
          }
        : audit && source === 'ON_DEVICE' && !viaFamily
          ? async (q: JudgeQuestion) => {
              const a = await audit(summary, q);
              return a.source === 'ON_DEVICE' ? readAuditReply(a.reply) : null;
            }
          : null;
      if (secondReading) {
        const targets = new Set(auditTargets(validated, batch).map((q) => q.qhash));
        const checked = new Map<string, ValidatedVerdict>();
        for (const q of batch.questions) {
          if (!targets.has(q.qhash) || input.signal?.aborted) continue;
          const reading = await secondReading(q);
          const first = validated.find((v) => v.qhash === q.qhash);
          if (!first) continue;
          const second = applyAudit(first, reading);
          audited++;
          if (second !== first) auditDropped++;
          checked.set(q.qhash, second);
        }
        validated = validated.map((v) => checked.get(v.qhash) ?? v);
      }
      verdicts = mergeVerdicts(verdicts, validated);
      questions += batch.questions.length;
      done += batch.questions.length;
      if (viaFamily && reply.kind !== 'ERROR') onFamily += batch.questions.length;
      else if (source === 'ON_DEVICE') onDevice += batch.questions.length;
      if (source === 'IN_CLOUD') inCloud += batch.questions.length;
      if (source !== null)
        record(
          validated,
          viaFamily ? 'FAMILY_DEVICE' : source === 'IN_CLOUD' ? 'IN_CLOUD' : 'ON_DEVICE',
        );
      // Hybrid: what a device answered badly goes to the cloud, when the patient allowed it.
      if (input.mode === 'CLOUD_BACKUP' && (source === 'ON_DEVICE' || viaFamily)) {
        const byHash = new Map(validated.map((v) => [v.qhash, v]));
        const again = batch.questions.filter((q) =>
          needsCloudRetry(byHash.get(q.qhash), q, summary),
        );
        if (again.length > 0 && !input.signal?.aborted) {
          const sub: JudgeBatch = {
            questions: again.map((q, i) => ({ ...q, label: `q${i + 1}` })),
          };
          const r2 = await input.judge.judge(summary, sub, input.mode, { cloud: true });
          if (r2.source === 'IN_CLOUD') {
            const v2 = validateJudgeReply(r2.reply, sub, summary);
            verdicts = mergeVerdicts(verdicts, v2);
            record(v2, 'IN_CLOUD');
            inCloud += sub.questions.length;
            retried += sub.questions.length;
            const fixed = new Map(v2.filter((v) => v.cacheable).map((v) => [v.qhash, v]));
            validated = validated.map((v) => fixed.get(v.qhash) ?? v);
          }
        }
      }
      unknown += validated.filter((v) => v.verdict === 'UNKNOWN').length;
      await input.onCheckpoint?.(verdicts);
      input.onEvent?.({ phase: 'JUDGE', done, total, source });
    }
    inc = screenIncremental(inc.cache, { ...base, verdicts });
    results = inc.results;
    if (input.signal?.aborted) break;
  }

  // Still open: the shortlisted trials' questions with no answer, or an Unknown one.
  const open = new Set<string>();
  const shortlisted = new Set(results.shortlist);
  for (const p of input.programs)
    if (shortlisted.has(p.nctId))
      for (const q of p.soft) if ((verdicts[q.qhash] ?? 'UNKNOWN') === 'UNKNOWN') open.add(q.qhash);

  const stats: ScreeningStats = {
    trials: input.programs.length,
    excluded: results.excluded.length,
    shortlisted: results.shortlist.length,
    questions,
    judgedOnDevice: onDevice,
    judgedInCloud: inCloud,
    ...(retried > 0 && { retriedInCloud: retried }),
    ...(audited > 0 && { audited, auditDropped }),
    ...(onFamily > 0 && { judgedOnFamily: onFamily }),
    unknown,
    rulesOnly,
    settledByRules: settledByRules.length,
    openQuestions: open.size,
  };
  input.onEvent?.({ phase: 'DONE', stats });
  return { results, verdicts, stats, sources, settledByRules };
}
