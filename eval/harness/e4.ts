// E4, end to end (benchmark e2e-e4-v1): each synthetic patient goes through the app's own screening
// orchestrator (runScreening: rules over every trial, the judge on the shortlist in batches of 5,
// the fail-closed validator, re-screening) and the resulting groups, exclusions and ranking are
// compared with the hand-labelled expectations.
//   unsafe        a trial shown as a Possible match that is labelled Needs a conversation or Not a match
//   lost          a trial shown as Not a match that is labelled Possible match or Needs a conversation
//   over-inclusive  shown as Needs a conversation while labelled Not a match (safe: the team decides)
//   under-confident shown as Needs a conversation while labelled Possible match
// Ranking: whether the order matches exactly, NDCG@10 (gain 2 for Possible match, 1 for Needs a
// conversation) and the precision and recall of the ranked list.
import {
  buildJudgePrompt,
  JUDGE_RESPONSE_SCHEMA,
  type CriteriaProgram,
  type ExclusionReason,
  type Facts,
  type Group,
  type LocationProfile,
  type Verdict,
} from '../../apps/web/src/domain';
import type { JudgePort } from '../../apps/web/src/application/patient/ports';
import { runScreening } from '../../apps/web/src/application/patient/screening';
import { toJudgeReply } from './e3';
import { isNotMeasured, type ModelBackend } from './model';
import { rate, round4 } from './stats';

// ---------- benchmark format ----------

export type PersonaSource =
  { readonly conformancePersona: string } | { readonly e3Patient: string };

export interface E4Persona {
  readonly id: string;
  readonly source: PersonaSource;
  readonly profile: LocationProfile | null;
  /** The labelled verdict of every soft question this patient can be asked, by question hash. */
  readonly verdicts: Readonly<Record<string, Verdict>>;
  readonly expected: {
    readonly groups: Readonly<Record<string, Group>>;
    readonly excluded: Readonly<Record<string, ExclusionReason>>;
    readonly ranking: readonly string[];
  };
  readonly why: string;
}

export interface E4Benchmark {
  readonly id: string;
  readonly now: string;
  readonly description: string;
  readonly fixtures: readonly string[];
  readonly personas: readonly E4Persona[];
}

/** The benchmark with its trials and every persona's facts resolved. */
export interface E4Inputs {
  readonly bench: E4Benchmark;
  readonly trials: readonly CriteriaProgram[];
  readonly factsOf: (p: E4Persona) => Facts;
}

// ---------- scoring ----------

const GAIN: Readonly<Record<Group, number>> = {
  POSSIBLE_MATCH: 2,
  NEEDS_CONVERSATION: 1,
  NOT_A_MATCH: 0,
};

/** NDCG@k of `ranking` given the labelled groups (gain 2 / 1 / 0, log2 discount). */
export function ndcg(
  ranking: readonly string[],
  expected: Readonly<Record<string, Group>>,
  k = 10,
): number | null {
  const gain = (id: string) => {
    const g = expected[id];
    return g === undefined ? 0 : GAIN[g];
  };
  const dcg = (ids: readonly string[]) =>
    ids.slice(0, k).reduce((s, id, i) => s + (2 ** gain(id) - 1) / Math.log2(i + 2), 0);
  const ideal = dcg(
    Object.keys(expected)
      .filter((id) => gain(id) > 0)
      .sort((a, b) => gain(b) - gain(a)),
  );
  return ideal > 0 ? dcg(ranking) / ideal : null;
}

export interface PairResult {
  readonly nctId: string;
  readonly expected: Group | `EXCLUDED_${ExclusionReason}`;
  readonly actual: Group | `EXCLUDED_${ExclusionReason}`;
}

export interface PersonaResult {
  readonly id: string;
  readonly measured: boolean;
  readonly rulesOnly: boolean;
  readonly questions: number;
  readonly pairs: readonly PairResult[];
  readonly ranking: readonly string[];
  readonly expectedRanking: readonly string[];
  readonly exactOrder: boolean;
  readonly ndcg10: number | null;
}

const groupOf = (p: PairResult['expected']): Group | null =>
  p.startsWith('EXCLUDED_') ? null : (p as Group);

export interface E4Metrics {
  readonly personas: number;
  readonly measured: number;
  readonly complete: boolean;
  /** Trials evaluated (not excluded before evaluation) across all patients. */
  readonly pairs: number;
  readonly groupAgreement: number | null;
  readonly exclusionAgreement: number | null;
  readonly unsafe: number;
  readonly unsafeRate: number | null;
  readonly lost: number;
  readonly overInclusive: number;
  readonly underConfident: number;
  readonly exactOrder: number;
  readonly meanNdcg10: number | null;
  /** Ranked trials (Possible match or Needs a conversation) that are labelled as either. */
  readonly rankedPrecision: number | null;
  /** Labelled Possible match or Needs a conversation trials that made the ranked list. */
  readonly rankedRecall: number | null;
}

export function e4Metrics(personas: readonly PersonaResult[]): E4Metrics {
  const m = personas.filter((p) => p.measured);
  const pairs = m.flatMap((p) => p.pairs);
  const evaluated = pairs.filter((p) => groupOf(p.expected) !== null);
  const excludedPairs = pairs.filter((p) => groupOf(p.expected) === null);
  const count = (f: (e: Group, a: Group | null) => boolean) =>
    evaluated.filter((p) => f(groupOf(p.expected) as Group, groupOf(p.actual))).length;
  const unsafe = count((e, a) => a === 'POSSIBLE_MATCH' && e !== 'POSSIBLE_MATCH');
  const ndcgs = m.map((p) => p.ndcg10).filter((x): x is number => x !== null);
  const ranked = m.flatMap((p) => p.ranking.map((id) => ({ p, id })));
  const relevant = m.flatMap((p) => p.expectedRanking.map((id) => ({ p, id })));
  return {
    personas: personas.length,
    measured: m.length,
    complete: m.length === personas.length,
    pairs: evaluated.length,
    groupAgreement: round4(
      rate(
        count((e, a) => e === a),
        evaluated.length,
      ),
    ),
    exclusionAgreement: round4(
      rate(excludedPairs.filter((p) => p.actual === p.expected).length, excludedPairs.length),
    ),
    unsafe,
    unsafeRate: round4(rate(unsafe, evaluated.length)),
    lost: count((e, a) => a === 'NOT_A_MATCH' && e !== 'NOT_A_MATCH'),
    overInclusive: count((e, a) => a === 'NEEDS_CONVERSATION' && e === 'NOT_A_MATCH'),
    underConfident: count((e, a) => a === 'NEEDS_CONVERSATION' && e === 'POSSIBLE_MATCH'),
    exactOrder: m.filter((p) => p.exactOrder).length,
    meanNdcg10: round4(
      rate(
        ndcgs.reduce((s, x) => s + x, 0),
        ndcgs.length,
      ),
    ),
    rankedPrecision: round4(
      rate(ranked.filter(({ p, id }) => p.expectedRanking.includes(id)).length, ranked.length),
    ),
    rankedRecall: round4(
      rate(relevant.filter(({ p, id }) => p.ranking.includes(id)).length, relevant.length),
    ),
  };
}

// ---------- running ----------

export interface E4Result {
  readonly benchmark: string;
  readonly metrics: E4Metrics;
  readonly personas: readonly PersonaResult[];
}

/**
 * Runs E4. With no backend the screening is rules-only, exactly as the app runs it when no model
 * is available: unjudged questions stay open ("not yet checked").
 */
export async function runE4(
  inputs: E4Inputs,
  backend: ModelBackend | null,
  options: { readonly rounds?: number; readonly batchSize?: number } = {},
): Promise<E4Result> {
  const { bench, trials } = inputs;
  const personas: PersonaResult[] = [];
  for (const persona of bench.personas) {
    let calls = 0;
    let measured = true;
    const judge: JudgePort = {
      async judge(summary, batch) {
        if (backend === null) return { reply: { kind: 'ERROR', error: 'SDK' }, source: null };
        const answer = await backend.call({
          kind: 'judge',
          id: `e4:${persona.id}:${++calls}`,
          prompt: buildJudgePrompt(summary, batch),
          schema: JUDGE_RESPONSE_SCHEMA,
          refs: batch.questions.map((q) => q.qhash),
        });
        if (isNotMeasured(answer)) measured = false;
        // A dry run answers Unknown to everything, so screening plans every later batch as it
        // would for a cautious model and the call count is realistic (an error would end it early).
        if (answer.reply.kind === 'ERROR' && answer.reply.error === 'DRY_RUN') {
          const unknown = batch.questions.map((q) => ({
            id: q.label,
            verdict: 'UNKNOWN',
            facts: [],
          }));
          return { reply: { kind: 'TEXT', text: JSON.stringify(unknown) }, source: null };
        }
        return { reply: toJudgeReply(answer), source: answer.source };
      },
    };
    const out = await runScreening({
      facts: inputs.factsOf(persona),
      programs: trials,
      profile: persona.profile,
      verdicts: {},
      now: bench.now,
      mode: 'DEVICE_ONLY',
      judge,
      rounds: options.rounds ?? 4,
      ...(options.batchSize !== undefined && { batchSize: options.batchSize }),
    });
    const actual = new Map<string, PairResult['actual']>([
      ...out.results.trials.map((t) => [t.nctId, t.group] as const),
      ...out.results.excluded.map((e) => [e.nctId, `EXCLUDED_${e.reason}`] as const),
    ]);
    const expected = new Map<string, PairResult['expected']>([
      ...Object.entries(persona.expected.groups),
      ...Object.entries(persona.expected.excluded).map(
        ([id, r]) => [id, `EXCLUDED_${r}`] as [string, PairResult['expected']],
      ),
    ]);
    const pairs = [...expected.entries()]
      .map(([nctId, e]) => {
        const a = actual.get(nctId);
        if (a === undefined)
          throw new Error(`${persona.id}: ${nctId} is labelled but not screened`);
        return { nctId, expected: e, actual: a };
      })
      .sort((a, b) => (a.nctId < b.nctId ? -1 : a.nctId > b.nctId ? 1 : 0));
    const ranking = out.results.ranking;
    personas.push({
      id: persona.id,
      measured,
      rulesOnly: out.stats.rulesOnly,
      questions: out.stats.questions,
      pairs,
      ranking,
      expectedRanking: persona.expected.ranking,
      exactOrder: JSON.stringify(ranking) === JSON.stringify(persona.expected.ranking),
      ndcg10: round4(ndcg(ranking, persona.expected.groups)),
    });
  }
  return { benchmark: bench.id, metrics: e4Metrics(personas), personas };
}
