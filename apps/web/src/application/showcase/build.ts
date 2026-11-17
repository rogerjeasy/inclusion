// Builds the public showcase from real data: the published trial list, screened for one synthetic
// patient with the app's own engine (same rules, same ranking, same simulators as the workspace).
// Pure, so it is unit-tested and runs the same in the operator script and in tests.
import {
  eligibilityCalendar,
  oneFactAway,
  screen,
  type CriteriaProgram,
  type Group,
  type Phase,
  type ScreenInput,
  type TrialResult,
} from '../../domain';
import { LANGUAGES } from '../i18n/locales';
import { careTeamQuestions } from '../patient/brief';
import {
  SHOWCASE_VERSION,
  type Condition,
  type SampleCriterion,
  type Showcase,
  type ShowcaseTrial,
} from './types';

/** The order of `Showcase.phases`. */
export const PHASE_ORDER: readonly Phase[] = [
  'EARLY_PHASE1',
  'PHASE1',
  'PHASE2',
  'PHASE3',
  'PHASE4',
  'NA',
];

/** Web, Android and iOS. */
const PLATFORMS = 3;
const MAX_TRIALS = 6;
const MAX_TEXT = 110;

const SCOPE_CONDITION: Readonly<Record<string, Condition>> = { BREAST: 'breast', NSCLC: 'lung' };

export interface ShowcaseManifest {
  readonly version: number;
  readonly trials: number;
  readonly gzipBytes: number;
  readonly builtAt: string;
}

export interface ShowcaseSample {
  readonly id: string;
  /** Synthetic first name. */
  readonly name: string;
  /** What the engine screens: confirmed facts, every published trial, location and verdicts. */
  readonly input: ScreenInput;
  /** A sentence from the synthetic records for each fact (fact ID → quote). */
  readonly quotes: Readonly<Record<string, string>>;
}

export const conditionOf = (p: CriteriaProgram): Condition | null => {
  for (const s of p.scope) {
    const c = SCOPE_CONDITION[s];
    if (c) return c;
  }
  return null;
};

const short = (text: string): boolean => text.trim().length > 0 && text.length <= MAX_TEXT;

function cityOf(p: CriteriaProgram, r: TrialResult): string | null {
  const site = r.nearestSite === null ? p.sites[0] : p.sites[r.nearestSite];
  if (!site) return null;
  return site.state ? `${site.city}, ${site.state}` : site.city;
}

function toTrial(
  p: CriteriaProgram,
  r: TrialResult,
  status: ShowcaseTrial['status'],
  opensOn?: string,
): ShowcaseTrial | null {
  const condition = conditionOf(p);
  if (!condition) return null;
  const open = r.openKey.length + r.openOther.length;
  return {
    id: p.nctId,
    title: p.title,
    condition,
    phase: p.phase,
    city: cityOf(p, r),
    distanceKm: r.distanceKm === null ? null : Math.round(r.distanceKm),
    status,
    ...(status === 'unknown' && { openQuestions: Math.max(open, 1) }),
    ...(opensOn !== undefined && { opensOn }),
  };
}

/** The trial's own words for a criterion: the span for a rule, the plain question for a soft one. */
function criterionText(p: CriteriaProgram, id: string, source: 'HARD' | 'SOFT'): string {
  if (source === 'SOFT') return p.soft.find((q) => q.id === id)?.plainQuestion ?? '';
  return p.hard.find((c) => c.id === id)?.span ?? '';
}

/** Up to three met inclusion rules and two open ones, each short enough to read on a phone. */
function criteriaOf(p: CriteriaProgram, r: TrialResult): SampleCriterion[] {
  const met: SampleCriterion[] = [];
  const open: SampleCriterion[] = [];
  for (const c of r.criteria) {
    const text = criterionText(p, c.id, c.source).trim();
    if (!short(text)) continue;
    // An exclusion that "passes" reads backwards next to "Met"; only inclusions are shown as met.
    if (c.outcome === 'PASS' && c.kind === 'INCLUSION' && met.length < 3)
      met.push({ id: c.id, text, result: 'met' });
    else if (c.outcome === 'OPEN' && open.length < 2)
      open.push({ id: c.id, text, result: 'unknown' });
  }
  return [...met, ...open];
}

/** The trial for the phone preview: the best-ranked one that shows both met and open rules. */
function pickScreening(
  ranked: readonly TrialResult[],
  byId: ReadonlyMap<string, CriteriaProgram>,
): Showcase['screening'] {
  let fallback: Showcase['screening'] = null;
  for (const r of ranked) {
    const p = byId.get(r.nctId);
    if (!p || !conditionOf(p)) continue;
    const criteria = criteriaOf(p, r);
    const met = criteria.filter((c) => c.result === 'met').length;
    const entry = { nctId: p.nctId, trialTitle: p.title, group: r.group, criteria };
    if (met >= 2 && criteria.length > met) return entry;
    if (fallback === null && criteria.length > 0) fallback = entry;
  }
  return fallback;
}

/**
 * A sentence from the synthetic record next to the met rule that read it. Record prose
 * ("ER negative (0%)") is preferred over a field dump ("birthDate: 1979-06-14").
 */
function pickEvidence(
  screening: NonNullable<Showcase['screening']>,
  results: readonly TrialResult[],
  quotes: Readonly<Record<string, string>>,
): Showcase['evidence'] {
  const trial = results.find((t) => t.nctId === screening.nctId);
  let best: { quote: string; fact: string; criterion: string; prose: boolean } | null = null;
  for (const shown of screening.criteria) {
    if (shown.result !== 'met') continue;
    const facts = trial?.criteria.find((c) => c.id === shown.id)?.facts ?? [];
    for (const fact of facts) {
      const quote = quotes[fact]?.trim();
      if (!quote || !short(quote)) continue;
      const prose = !/^[A-Za-z.[\]0-9]+:\s/.test(quote);
      if (best === null || (prose && !best.prose))
        best = { quote, fact, criterion: shown.text, prose };
    }
  }
  return best && { quote: best.quote, fact: best.fact, criterion: best.criterion };
}

/** Possible matches first, then a trial that opens later, then the nearest to discuss, both cancers. */
function pickTrials(
  ranked: readonly TrialResult[],
  calendar: readonly { nctId: string; date: string }[],
  all: readonly TrialResult[],
  byId: ReadonlyMap<string, CriteriaProgram>,
): ShowcaseTrial[] {
  const out: ShowcaseTrial[] = [];
  const seen = new Set<string>();
  const add = (t: ShowcaseTrial | null) => {
    if (!t || seen.has(t.id) || out.length >= MAX_TRIALS) return;
    seen.add(t.id);
    out.push(t);
  };
  const result = (id: string) => all.find((r) => r.nctId === id);
  for (const r of ranked.filter((x) => x.group === 'POSSIBLE_MATCH').slice(0, 3)) {
    const p = byId.get(r.nctId);
    if (p) add(toTrial(p, r, 'possible'));
  }
  for (const c of calendar.slice(0, 1)) {
    const p = byId.get(c.nctId);
    const r = result(c.nctId);
    if (p && r) add(toTrial(p, r, 'later', c.date));
  }
  // Alternate cancer types so every filter tab has trials.
  const needs = ranked.filter((x) => x.group === 'NEEDS_CONVERSATION');
  const queues = new Map<Condition, TrialResult[]>();
  for (const r of needs) {
    const p = byId.get(r.nctId);
    const c = p && conditionOf(p);
    if (c) queues.set(c, [...(queues.get(c) ?? []), r]);
  }
  while (out.length < MAX_TRIALS && [...queues.values()].some((q) => q.length > 0)) {
    for (const q of queues.values()) {
      const r = q.shift();
      const p = r && byId.get(r.nctId);
      if (r && p) add(toTrial(p, r, 'unknown'));
    }
  }
  return out;
}

/** Builds the showcase for one synthetic patient. */
export function buildShowcase(
  manifest: ShowcaseManifest,
  sample: ShowcaseSample,
  now: Date,
): Showcase {
  const { input } = sample;
  const results = screen(input);
  const impacts = oneFactAway(input, results);
  const calendar = eligibilityCalendar(input, results);
  const byId = new Map(input.trials.map((p) => [p.nctId, p]));
  const ranked = results.ranking
    .map((id) => results.trials.find((t) => t.nctId === id))
    .filter((t): t is TrialResult => t !== undefined);

  const groups: Record<Group, number> = {
    POSSIBLE_MATCH: 0,
    NEEDS_CONVERSATION: 0,
    NOT_A_MATCH: 0,
  };
  for (const t of results.trials) groups[t.group]++;

  const screening = pickScreening(ranked, byId);
  const evidence = screening && pickEvidence(screening, results.trials, sample.quotes);
  // The brief's first question: a fact that settles trials, else the one open in the most trials.
  const top = careTeamQuestions(results, impacts, new Set(Object.keys(input.facts)), 1)[0];
  const at = now.toISOString();

  return {
    v: SHOWCASE_VERSION,
    builtAt: at,
    bundle: { version: manifest.version, trials: manifest.trials, builtAt: manifest.builtAt },
    patient: {
      id: sample.id,
      name: sample.name,
      facts: Object.keys(input.facts).length,
      groups,
    },
    stats: [
      { id: 'healthData', value: 0 },
      { id: 'trials', value: manifest.trials },
      { id: 'languages', value: LANGUAGES.length },
      { id: 'platforms', value: PLATFORMS },
    ],
    trials: pickTrials(ranked, calendar, results.trials, byId),
    screening,
    evidence,
    topFact: top
      ? {
          fact: top.fact,
          settles: top.settles,
          ...(top.openIn !== undefined && { openIn: top.openIn }),
        }
      : null,
    // What one check really moves: the public trial list in, nothing out.
    ledger: [
      {
        id: 'bundle',
        kind: 'bundle',
        bytesSent: 0,
        bytesReceived: manifest.gzipBytes,
        at: manifest.builtAt,
      },
      { id: 'screening', kind: 'screening', bytesSent: 0, bytesReceived: 0, at },
      { id: 'brief', kind: 'brief', bytesSent: 0, bytesReceived: 0, at },
    ],
    phases: PHASE_ORDER.map((ph) => input.trials.filter((p) => p.phase.includes(ph)).length),
  };
}

/** Of several patients' showcases, the one with the most possible matches, then the most to discuss. */
export function pickShowcase(candidates: readonly Showcase[]): Showcase | null {
  let best: Showcase | null = null;
  for (const s of candidates) {
    if (
      best === null ||
      s.patient.groups.POSSIBLE_MATCH > best.patient.groups.POSSIBLE_MATCH ||
      (s.patient.groups.POSSIBLE_MATCH === best.patient.groups.POSSIBLE_MATCH &&
        s.trials.length > best.trials.length)
    )
      best = s;
  }
  return best;
}
