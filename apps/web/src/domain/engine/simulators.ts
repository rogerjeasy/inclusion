// Simulators (architecture §9.5). Each one re-runs the engine on a modified copy of the facts or
// the date, so they share the engine's semantics and its conformance vectors. None calls a model.
import { factDef, isChemotherapyClass, type FactDef } from './catalog';
import { evaluateTrial } from './classify';
import {
  addDays,
  addWindow,
  compareDates,
  formatIsoDate,
  type CivilDate,
  type Window,
} from './dates';
import { isKnown, resolveFact, sortFactIds } from './facts';
import { factsOf } from './predicates';
import { compareText, indexTrials } from './rank';
import { EngineInputError, requireDate, screen, screenTrial } from './screen';
import { isComposite } from './types';
import type {
  CriteriaProgram,
  Facts,
  FactInput,
  Group,
  HardCriterion,
  Predicate,
  ScreenInput,
  ScreeningResults,
  SoftQuestion,
  TrialResult,
  Truth,
  Verdict,
  Verdicts,
} from './types';

const programsOf = (input: ScreenInput): Map<string, CriteriaProgram> => indexTrials(input.trials);

/** Drops cached verdicts for soft questions that read any of the changed facts. */
export function invalidateVerdicts(
  trials: readonly CriteriaProgram[],
  verdicts: Verdicts,
  changed: ReadonlySet<string>,
): Verdicts {
  const stale = new Set<string>();
  for (const t of trials)
    for (const q of t.soft) if (q.facts.some((f) => changed.has(f))) stale.add(q.qhash);
  const next: Record<string, Verdict> = {};
  for (const [qhash, v] of Object.entries(verdicts)) if (!stale.has(qhash)) next[qhash] = v;
  return next;
}

// ---------- Door Check (MAT-08) ----------

export interface TreatmentPlan {
  /** A prior_therapy_classes member, for example ADC_TOPO1. */
  readonly therapyClass: string;
  /** A new regimen in the metastatic setting: adds a line and resets the last-therapy dates. */
  readonly newMetastaticLine: boolean;
}

export interface DoorChange {
  readonly nctId: string;
  readonly from: Group;
  readonly to: Group;
  /** The criteria responsible: newly failing for a closed door, no longer failing for an opened one. */
  readonly criteria: readonly string[];
}

export interface DoorCheckResult {
  readonly plan: TreatmentPlan;
  /** Possible or Needs a conversation today, Not a match after the treatment. */
  readonly closes: readonly DoorChange[];
  /** Not a match today, Possible or Needs a conversation after the treatment. */
  readonly opens: readonly DoorChange[];
  /** Moves between Possible match and Needs a conversation. */
  readonly shifts: readonly DoorChange[];
}

/** The patient's facts as they would be after starting the planned treatment. */
export function applyPlan(
  facts: Facts,
  plan: TreatmentPlan,
  nowIso: string,
): { facts: Facts; changed: Set<string> } {
  const now = requireDate(nowIso);
  const classes = factDef('prior_therapy_classes');
  if (!classes?.domain.includes(plan.therapyClass)) {
    throw new EngineInputError(`unknown therapy class: ${plan.therapyClass}`);
  }
  const next: Record<string, FactInput> = { ...facts };
  const changed = new Set<string>(['prior_therapy_classes']);
  const current = resolveFact(facts, 'prior_therapy_classes', now);
  const members =
    current.state === 'SET' ? (facts.prior_therapy_classes?.value as readonly string[]) : [];
  next.prior_therapy_classes = {
    value: members.includes(plan.therapyClass) ? members : [...members, plan.therapyClass],
    complete: current.state === 'SET' && current.complete,
  };
  if (plan.newMetastaticLine) {
    const lines = resolveFact(facts, 'prior_lines_metastatic', now);
    if (lines.state === 'SCALAR') {
      next.prior_lines_metastatic = { value: (lines.value as number) + 1 };
      changed.add('prior_lines_metastatic');
    }
    next.last_systemic_therapy_date = { value: nowIso };
    changed.add('last_systemic_therapy_date');
    if (isChemotherapyClass(plan.therapyClass)) {
      next.last_chemotherapy_date = { value: nowIso };
      changed.add('last_chemotherapy_date');
    }
  }
  return { facts: next, changed };
}

export function doorCheck(input: ScreenInput, plan: TreatmentPlan): DoorCheckResult {
  const before = screen(input);
  const { facts, changed } = applyPlan(input.facts, plan, input.now);
  const after = screen({
    ...input,
    facts,
    verdicts: invalidateVerdicts(input.trials, input.verdicts, changed),
  });
  const afterById = new Map(after.trials.map((t) => [t.nctId, t]));
  const closes: DoorChange[] = [];
  const opens: DoorChange[] = [];
  const shifts: DoorChange[] = [];
  for (const b of before.trials) {
    const a = afterById.get(b.nctId);
    if (!a || a.group === b.group) continue;
    if (a.group === 'NOT_A_MATCH') {
      closes.push({
        nctId: b.nctId,
        from: b.group,
        to: a.group,
        criteria: a.reasons.filter((r) => !b.reasons.includes(r)),
      });
    } else if (b.group === 'NOT_A_MATCH') {
      opens.push({
        nctId: b.nctId,
        from: b.group,
        to: a.group,
        criteria: b.reasons.filter((r) => !a.reasons.includes(r)),
      });
    } else {
      const moved =
        a.group === 'NEEDS_CONVERSATION'
          ? a.openKey.filter((o) => !b.openKey.includes(o))
          : b.openKey;
      shifts.push({ nctId: b.nctId, from: b.group, to: a.group, criteria: moved });
    }
  }
  const byId = (x: DoorChange, y: DoorChange): number => compareText(x.nctId, y.nctId);
  return { plan, closes: closes.sort(byId), opens: opens.sort(byId), shifts: shifts.sort(byId) };
}

// ---------- Eligibility Calendar (MAT-07) ----------

export interface CalendarEntry {
  readonly nctId: string;
  /** Earliest possible date, per the patient's records. The site confirms. */
  readonly date: string;
  /** The time-window criteria that hold the trial back until then. */
  readonly criteria: readonly string[];
  /** The group the trial would be in on that date. */
  readonly groupOnDate: Group;
}

type ElapsedCriterion = HardCriterion & {
  readonly op: 'elapsedAtLeast';
  readonly fact: string;
  readonly value: Window;
};

const isElapsedAtLeast = (c: HardCriterion): c is ElapsedCriterion => c.op === 'elapsedAtLeast';

/**
 * For trials that are Not a match today only because of `elapsedAtLeast` windows, the earliest
 * date when every window is satisfied, confirmed by re-screening the trial on that date.
 */
export function eligibilityCalendar(
  input: ScreenInput,
  results: ScreeningResults = screen(input),
): CalendarEntry[] {
  const now = requireDate(input.now);
  const programs = programsOf(input);
  const entries: CalendarEntry[] = [];
  for (const t of results.trials) {
    if (t.group !== 'NOT_A_MATCH') continue;
    const trial = programs.get(t.nctId);
    if (!trial) continue;
    const failing = trial.hard.filter((c) => t.reasons.includes(c.id));
    if (failing.length !== t.reasons.length || !failing.every(isElapsedAtLeast)) continue;
    let earliest: CivilDate | null = null;
    for (const c of failing as ElapsedCriterion[]) {
      const r = resolveFact(input.facts, c.fact, now);
      if (r.state !== 'DATE') {
        earliest = null;
        break;
      }
      const opensOn = addWindow(r.date, c.value);
      if (earliest === null || compareDates(opensOn, earliest) > 0) earliest = opensOn;
    }
    if (earliest === null || compareDates(earliest, now) <= 0) continue;
    const later = screenTrial(trial, input.facts, input.verdicts, input.profile, earliest);
    if (later.group === 'NOT_A_MATCH') continue; // something else closes by then
    entries.push({
      nctId: t.nctId,
      date: formatIsoDate(earliest),
      criteria: failing.map((c) => c.id),
      groupOnDate: later.group,
    });
  }
  return entries.sort((a, b) => compareText(a.date, b.date) || compareText(a.nctId, b.nctId));
}

// ---------- One Fact Away (MAT-06) ----------

export interface FactImpact {
  readonly fact: string;
  /** Trials that leave Needs a conversation whatever the value turns out to be. */
  readonly settles: number;
  /** settles weighted by 1 / (1 + distanceKm / 50), rounded to 4 decimals. */
  readonly score: number;
  readonly trials: readonly string[];
}

function collectPredicates(p: Predicate, fact: string, out: Predicate[]): void {
  if (isComposite(p)) {
    for (const a of p.args) collectPredicates(a, fact, out);
  } else if (p.fact === fact) {
    out.push(p);
  }
}

const clampTo = (def: FactDef, n: number): number | null => {
  if (!Number.isFinite(n)) return null;
  if (def.minimum !== null && n < def.minimum) return null;
  if (def.maximum !== null && n > def.maximum) return null;
  return def.kind === 'integer' ? (Number.isInteger(n) ? n : null) : Math.round(n * 1e6) / 1e6;
};

/** The candidate values of an unknown fact: its domain, or thresholds ± one unit (§9.5). */
function candidates(
  def: FactDef,
  preds: readonly Predicate[],
  facts: Facts,
  now: CivilDate,
  nowIso: string,
): FactInput[] {
  const dated = (input: FactInput): FactInput =>
    def.maxAgeMonths !== null ? { ...input, observedAt: nowIso } : input;
  switch (def.kind) {
    case 'enum':
      return def.domain.map((v) => dated({ value: v }));
    case 'boolean':
      return [dated({ value: true }), dated({ value: false })];
    case 'integer':
    case 'number': {
      const points = new Set<number>();
      const around = (t: number): void => {
        for (const x of [t - def.step, t, t + def.step]) {
          const c = clampTo(def, x);
          if (c !== null) points.add(c);
        }
      };
      for (const p of preds) {
        if (p.op === 'gte' || p.op === 'lte') around(p.value);
        else if (p.op === 'between') {
          around(p.value.min);
          around(p.value.max);
        } else if (p.op === 'eq' && typeof p.value === 'number') around(p.value);
        else if ((p.op === 'in' || p.op === 'notIn') && Array.isArray(p.value)) {
          p.value.forEach((v) => typeof v === 'number' && around(v));
        }
      }
      if (points.size === 0) points.add(def.minimum ?? 0);
      return [...points].sort((a, b) => a - b).map((v) => dated({ value: v }));
    }
    case 'date': {
      const dates = new Map<number, CivilDate>();
      const add = (d: CivilDate): void => {
        if (compareDates(d, now) <= 0) dates.set(compareDates(d, { y: 1970, m: 1, d: 1 }), d);
      };
      for (const p of preds) {
        const w: Window | null =
          p.op === 'elapsedAtLeast' || p.op === 'elapsedAtMost'
            ? p.value
            : p.op === 'withinMonths'
              ? { months: p.value }
              : null;
        if (!w) continue;
        const boundary = addWindow(now, w, -1);
        add(boundary);
        add(addDays(boundary, p.op === 'elapsedAtLeast' ? 1 : -1));
      }
      if (dates.size === 0) add(now);
      return [...dates.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, d]) => ({ value: formatIsoDate(d) }));
    }
    case 'set': {
      const r = resolveFact(facts, def.id, now);
      const base = r.state === 'SET' ? (facts[def.id]?.value as readonly string[]) : [];
      const referenced = new Set<string>();
      for (const p of preds)
        if (p.op === 'exists' || p.op === 'absent') p.value.forEach((m) => referenced.add(m));
      const out: FactInput[] = [{ value: base, complete: true }];
      for (const m of def.domain) {
        if (referenced.has(m) && !base.includes(m))
          out.push({ value: [...base, m], complete: true });
      }
      return out;
    }
  }
}

/** Unknown facts, ranked by how many Needs-a-conversation trials they would settle. */
export function oneFactAway(
  input: ScreenInput,
  results: ScreeningResults = screen(input),
): FactImpact[] {
  const now = requireDate(input.now);
  const programs = programsOf(input);
  const needs = results.trials.filter((t) => t.group === 'NEEDS_CONVERSATION');

  // Facts named by an OPEN key criterion in a Needs-a-conversation trial.
  const named = new Map<string, TrialResult[]>();
  for (const t of needs) {
    const facts = new Set(
      t.criteria.filter((c) => c.outcome === 'OPEN' && c.key).flatMap((c) => c.unknownFacts),
    );
    for (const f of facts)
      if (!isKnown(input.facts, f, now)) named.set(f, [...(named.get(f) ?? []), t]);
  }

  const impacts: FactImpact[] = [];
  for (const fact of sortFactIds(named.keys())) {
    const def = factDef(fact);
    const trials = named.get(fact);
    if (!def || !trials) continue;
    const preds: Predicate[] = [];
    for (const t of trials)
      for (const c of programs.get(t.nctId)?.hard ?? []) collectPredicates(c, fact, preds);
    const values = candidates(def, preds, input.facts, now, input.now);
    const settled: TrialResult[] = [];
    for (const t of trials) {
      const trial = programs.get(t.nctId);
      if (!trial) continue;
      const leaves = values.every((v) => {
        const facts: Facts = { ...input.facts, [fact]: v };
        // A soft question counts as settled only when every fact it lists becomes known.
        const override = (q: SoftQuestion): Truth | undefined => {
          if (Object.hasOwn(input.verdicts, q.qhash) && input.verdicts[q.qhash] !== 'UNKNOWN')
            return undefined;
          if (!q.facts.includes(fact) || !q.facts.every((f) => isKnown(facts, f, now)))
            return undefined;
          return q.kind === 'INCLUSION' ? 'TRUE' : 'FALSE';
        };
        return (
          evaluateTrial(trial, facts, input.verdicts, now, override).group !== 'NEEDS_CONVERSATION'
        );
      });
      if (leaves) settled.push(t);
    }
    if (settled.length === 0) continue;
    const score = settled.reduce((s, t) => s + 1 / (1 + (t.distanceKm ?? 0) / 50), 0);
    impacts.push({
      fact,
      settles: settled.length,
      score: Math.round(score * 1e4) / 1e4,
      trials: settled.map((t) => t.nctId).sort(compareText),
    });
  }
  const n = (f: string): number => factDef(f)?.n ?? 0;
  return impacts.sort(
    (a, b) => b.score - a.score || b.settles - a.settles || n(a.fact) - n(b.fact),
  );
}

// ---------- Near misses (MAT-09) ----------

export interface NearMiss {
  readonly nctId: string;
  readonly criterion: string;
  readonly reason: 'RESCREENED' | 'TIME_WINDOW';
  readonly facts: readonly string[];
}

const TIME_OPS: ReadonlySet<string> = new Set(['elapsedAtLeast', 'elapsedAtMost', 'withinMonths']);

/** Trials that fail on exactly one criterion that may change: a re-measured lab or a time window. */
export function nearMisses(
  input: ScreenInput,
  results: ScreeningResults = screen(input),
): NearMiss[] {
  const programs = programsOf(input);
  const out: NearMiss[] = [];
  for (const t of results.trials) {
    if (t.group !== 'NOT_A_MATCH' || t.reasons.length !== 1) continue;
    const c = programs.get(t.nctId)?.hard.find((h) => h.id === t.reasons[0]);
    if (!c) continue;
    const reason = c.rescreened === true ? 'RESCREENED' : TIME_OPS.has(c.op) ? 'TIME_WINDOW' : null;
    if (reason) out.push({ nctId: t.nctId, criterion: c.id, reason, facts: factsOf(c) });
  }
  return out.sort((a, b) => compareText(a.nctId, b.nctId));
}
