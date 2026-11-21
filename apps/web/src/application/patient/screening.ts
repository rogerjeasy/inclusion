// Screening orchestrator (architecture §9.3, §10.4; MAT-01/02/03/13, UX-02). Rules first, over every
// trial. Then the soft questions of the shortlist go to the judge, at most 5 per call, built only
// from the de-identified summary. Every reply passes the fail-closed validator; verdicts are
// checkpointed after each batch, so a paused or closed tab resumes where it left off. Finally the
// trials are screened again with the new verdicts.
import {
  mergeVerdicts,
  planJudging,
  screenIncremental,
  summarize,
  validateJudgeReply,
  type CriteriaProgram,
  type Facts,
  type LocationProfile,
  type ScreeningResults,
  type Verdicts,
} from '../../domain';
import type { InferenceSource, JudgePort, PrivacyMode } from './ports';

export interface ScreeningStats {
  readonly trials: number;
  readonly excluded: number;
  readonly shortlisted: number;
  readonly questions: number;
  readonly judgedOnDevice: number;
  readonly judgedInCloud: number;
  /** Hearth: questions answered on a trusted family device (end to end encrypted). */
  readonly judgedOnFamily?: number;
  /** Answers the validator turned into Unknown, or that the model could not answer. */
  readonly unknown: number;
  /** The judge was not available (no on-device model and no cloud backup). */
  readonly rulesOnly: boolean;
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
}

export async function runScreening(input: ScreeningInput): Promise<ScreeningOutput> {
  const base = {
    facts: input.facts,
    trials: input.programs,
    profile: input.profile,
    now: input.now,
    ...(input.shortlistSize !== undefined && { config: { shortlistSize: input.shortlistSize } }),
  };
  let verdicts = input.verdicts;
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
  let rulesOnly = false;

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
      const validated = validateJudgeReply(reply, batch, summary);
      verdicts = mergeVerdicts(verdicts, validated);
      questions += batch.questions.length;
      done += batch.questions.length;
      const viaFamily = r.rung === 'FAMILY_DEVICE';
      if (viaFamily && reply.kind !== 'ERROR') onFamily += batch.questions.length;
      else if (source === 'ON_DEVICE') onDevice += batch.questions.length;
      if (source === 'IN_CLOUD') inCloud += batch.questions.length;
      unknown += validated.filter((v) => v.verdict === 'UNKNOWN').length;
      await input.onCheckpoint?.(verdicts);
      input.onEvent?.({ phase: 'JUDGE', done, total, source });
    }
    inc = screenIncremental(inc.cache, { ...base, verdicts });
    results = inc.results;
    if (input.signal?.aborted) break;
  }

  const stats: ScreeningStats = {
    trials: input.programs.length,
    excluded: results.excluded.length,
    shortlisted: results.shortlist.length,
    questions,
    judgedOnDevice: onDevice,
    judgedInCloud: inCloud,
    ...(onFamily > 0 && { judgedOnFamily: onFamily }),
    unknown,
    rulesOnly,
  };
  input.onEvent?.({ phase: 'DONE', stats });
  return { results, verdicts, stats };
}
