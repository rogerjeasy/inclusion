// The TypeScript conformance runner (OPS-04): runs one conformance-1 vector through the engine
// and returns every observable output, keyed like the vector's `expect` section.
import { loadFixture, loadPersona, type Vector } from '@inclusion/conformance';
import {
  buildJudgePrompt,
  crossroads,
  doorCheck,
  eligibilityCalendar,
  estimateTokens,
  mergeVerdicts,
  nearMisses,
  oneFactAway,
  planJudging,
  screen,
  settleVerdicts,
  summarize,
  validateJudgeReply,
  type CriteriaProgram,
  type Facts,
  type JudgeReply,
  type ScreenInput,
  type Verdicts,
} from '@/domain';

export type Outputs = Record<string, unknown>;

export function runVector(v: Vector): Outputs {
  const merged: Record<string, unknown> = {
    ...(v.persona ? loadPersona(v.persona).facts : (v.facts ?? {})),
    ...(v.factsPatch ?? {}),
  };
  for (const [k, val] of Object.entries(merged)) if (val === null) delete merged[k];
  const facts = merged as unknown as Facts;
  const trials = v.trials.map((f) => loadFixture(f) as CriteriaProgram);
  const base: ScreenInput = {
    facts,
    trials,
    profile: v.profile,
    // Rules settle what they can before the judge round, as runScreening does (settle-*.json).
    verdicts: settleVerdicts(trials, facts, (v.verdicts ?? {}) as Verdicts, v.now),
    now: v.now,
    ...(v.config?.shortlistSize !== undefined
      ? { config: { shortlistSize: v.config.shortlistSize } }
      : {}),
  };

  const out: Outputs = {};
  const summary = summarize(facts, v.now);
  out.summary = summary.text;
  out.summaryTokens = estimateTokens(summary.text);

  // Judge round: plan from the first screening, validate the replies, merge, then re-screen.
  const first = screen(base);
  const batches = planJudging(
    first,
    trials,
    base.verdicts,
    v.config?.batchSize !== undefined ? { batchSize: v.config.batchSize } : {},
  );
  out.judgeBatches = batches.map((b) => b.questions.map((q) => q.qhash));
  if (batches[0]) out.prompt = buildJudgePrompt(summary, batches[0]);
  let verdicts = base.verdicts;
  const validator: unknown[] = [];
  (v.judgeReplies ?? []).forEach((reply, i) => {
    const batch = batches[i];
    if (!batch) return;
    const validated = validateJudgeReply(reply as JudgeReply, batch, summary);
    validator.push(
      validated.map((x) => ({ label: x.label, verdict: x.verdict, reason: x.reason })),
    );
    verdicts = mergeVerdicts(verdicts, validated);
  });
  out.validator = validator;
  out.verdictsAfter = verdicts;

  const input: ScreenInput = { ...base, verdicts };
  const results = screen(input);
  out.groups = Object.fromEntries(results.trials.map((t) => [t.nctId, t.group]));
  out.reasons = Object.fromEntries(
    results.trials.filter((t) => t.reasons.length > 0).map((t) => [t.nctId, t.reasons]),
  );
  out.openKey = Object.fromEntries(
    results.trials.filter((t) => t.openKey.length > 0).map((t) => [t.nctId, t.openKey]),
  );
  out.criteria = Object.fromEntries(
    results.trials.map((t) => [
      t.nctId,
      Object.fromEntries(t.criteria.map((c) => [c.id, c.outcome])),
    ]),
  );
  out.unknownReasons = Object.fromEntries(
    results.trials.map((t) => [
      t.nctId,
      Object.fromEntries(
        t.criteria.filter((c) => c.unknownReasons.length > 0).map((c) => [c.id, c.unknownReasons]),
      ),
    ]),
  );
  out.ranking = results.ranking;
  out.shortlist = results.shortlist;
  out.excluded = Object.fromEntries(results.excluded.map((e) => [e.nctId, e.reason]));
  out.distances = Object.fromEntries(results.trials.map((t) => [t.nctId, t.distanceKm]));
  out.notYetChecked = results.trials.filter((t) => t.notYetChecked).map((t) => t.nctId);
  out.calendar = eligibilityCalendar(input, results).map((e) => ({
    nctId: e.nctId,
    date: e.date,
    criteria: e.criteria,
  }));
  out.oneFactAway = oneFactAway(input, results).map((f) => ({
    fact: f.fact,
    settles: f.settles,
    score: f.score,
    trials: f.trials,
  }));
  out.nearMisses = nearMisses(input, results).map((n) => ({
    nctId: n.nctId,
    criterion: n.criterion,
    reason: n.reason,
  }));
  if (v.doorCheckPlan) {
    const d = doorCheck(input, v.doorCheckPlan);
    const strip = (
      xs: readonly { nctId: string; from: string; to: string; criteria: readonly string[] }[],
    ) => xs.map((x) => ({ nctId: x.nctId, from: x.from, to: x.to, criteria: x.criteria }));
    out.doorCheck = { closes: strip(d.closes), opens: strip(d.opens), shifts: strip(d.shifts) };
  }
  if (v.crossroadsPaths) {
    const c = crossroads(input, v.crossroadsPaths, {
      stopAfterMonths: v.crossroadsStopMonths ?? 6,
    });
    out.crossroads = {
      openNow: c.openNow,
      stopAfterMonths: c.stopAfterMonths,
      paths: c.paths.map((p) => ({
        pathId: p.pathId,
        status: p.status,
        therapyClass: p.therapyClass,
        startDate: p.startDate,
        stopDate: p.stopDate,
        ownGroup: p.ownGroup,
        openNow: p.openNow,
        closed: p.closed.map((d) => ({ nctId: d.nctId, criteria: d.criteria })),
        stillOpen: p.stillOpen,
        opened: p.opened.map((d) => ({ nctId: d.nctId, criteria: d.criteria })),
        opensOn: p.opensOn.map((d) => ({ nctId: d.nctId, date: d.date })),
        travel: p.travel,
        timeline: p.timeline.map((e) => ({
          kind: e.kind,
          date: e.date,
          day: e.day,
          ...(e.nctId !== undefined && { nctId: e.nctId }),
        })),
      })),
    };
  }
  return out;
}

/** Expectations that list a subset (per-criterion outcomes) are compared as a subset. */
export const SUBSET_KEYS: ReadonlySet<string> = new Set(['criteria', 'unknownReasons']);
