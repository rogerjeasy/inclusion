// Narrows the downloaded showcase (untrusted JSON) to the Showcase shape. Anything off in the
// envelope means "no showcase"; a single malformed trial or row is dropped, not shown.
import type { Group, Phase } from '../../domain';
import {
  CONDITIONS,
  SHOWCASE_VERSION,
  type Condition,
  type LedgerKind,
  type MatchStatus,
  type SampleCriterion,
  type Showcase,
  type ShowcaseLedgerEntry,
  type ShowcaseTrial,
  type Stat,
  type StatId,
} from './types';

type Obj = Record<string, unknown>;

const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const str = (x: unknown, max = 600): x is string => typeof x === 'string' && x.length <= max;
const count = (x: unknown): x is number =>
  typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 1e10;
const isDate = (x: unknown): x is string => str(x, 40) && !Number.isNaN(Date.parse(x));
const arr = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : []);
const oneOf =
  <T extends string>(values: readonly T[]) =>
  (x: unknown): x is T =>
    typeof x === 'string' && (values as readonly string[]).includes(x);

const GROUPS = ['POSSIBLE_MATCH', 'NEEDS_CONVERSATION', 'NOT_A_MATCH'] as const;
const PHASES = ['EARLY_PHASE1', 'PHASE1', 'PHASE2', 'PHASE3', 'PHASE4', 'NA'] as const;
const isGroup = oneOf<Group>(GROUPS);
const isPhase = oneOf<Phase>(PHASES);
const isCondition = oneOf<Condition>(CONDITIONS);
const isStatus = oneOf<MatchStatus>(['possible', 'unknown', 'later']);
const isKind = oneOf<LedgerKind>(['bundle', 'screening', 'brief']);
const isStat = oneOf<StatId>(['healthData', 'trials', 'languages', 'platforms']);
const NCT = /^NCT\d{8}$/;

function trial(x: unknown): ShowcaseTrial | null {
  if (!isObj(x)) return null;
  const { id, title, condition, phase, city, distanceKm, status, openQuestions, opensOn } = x;
  if (!str(id) || !NCT.test(id) || !str(title) || !isCondition(condition) || !isStatus(status))
    return null;
  if (city !== null && !str(city, 120)) return null;
  if (distanceKm !== null && !count(distanceKm)) return null;
  if (status === 'later' && !isDate(opensOn)) return null;
  return {
    id,
    title,
    condition,
    phase: arr(phase, 6).filter(isPhase),
    city,
    distanceKm,
    status,
    ...(status === 'unknown' && count(openQuestions) && { openQuestions }),
    ...(status === 'later' && isDate(opensOn) && { opensOn }),
  };
}

function criterion(x: unknown): SampleCriterion | null {
  if (!isObj(x) || !str(x.id, 80) || !str(x.text, 300)) return null;
  if (x.result !== 'met' && x.result !== 'unknown') return null;
  return { id: x.id, text: x.text, result: x.result };
}

function ledgerEntry(x: unknown): ShowcaseLedgerEntry | null {
  if (!isObj(x) || !str(x.id, 40) || !isKind(x.kind) || !isDate(x.at)) return null;
  if (!count(x.bytesSent) || !count(x.bytesReceived)) return null;
  return {
    id: x.id,
    kind: x.kind,
    bytesSent: x.bytesSent,
    bytesReceived: x.bytesReceived,
    at: x.at,
  };
}

const present = <T>(x: T | null): x is T => x !== null;

export function parseShowcase(raw: unknown): Showcase | null {
  if (!isObj(raw) || raw.v !== SHOWCASE_VERSION || !isDate(raw.builtAt)) return null;
  const { bundle, patient } = raw;
  if (!isObj(bundle) || !count(bundle.version) || !count(bundle.trials) || !isDate(bundle.builtAt))
    return null;
  if (!isObj(patient) || !str(patient.id, 40) || !str(patient.name, 40) || !count(patient.facts))
    return null;
  const g = patient.groups;
  if (!isObj(g) || !GROUPS.every((k) => count(g[k]))) return null;
  const groups = Object.fromEntries(GROUPS.map((k) => [k, g[k] as number])) as Record<
    Group,
    number
  >;

  const stats: Stat[] = arr(raw.stats, 8)
    .filter(isObj)
    .filter((s) => isStat(s.id) && count(s.value))
    .map((s) => ({ id: s.id as StatId, value: s.value as number }));

  let screening: Showcase['screening'] = null;
  const s = raw.screening;
  if (isObj(s) && str(s.nctId) && NCT.test(s.nctId) && str(s.trialTitle) && isGroup(s.group)) {
    screening = {
      nctId: s.nctId,
      trialTitle: s.trialTitle,
      group: s.group,
      criteria: arr(s.criteria, 8).map(criterion).filter(present),
    };
  }
  const e = raw.evidence;
  const evidence =
    isObj(e) && str(e.quote, 300) && str(e.fact, 80) && str(e.criterion, 300)
      ? { quote: e.quote, fact: e.fact, criterion: e.criterion }
      : null;
  const f = raw.topFact;
  const topFact =
    isObj(f) && str(f.fact, 80) && count(f.settles)
      ? { fact: f.fact, settles: f.settles, ...(count(f.openIn) && { openIn: f.openIn }) }
      : null;

  return {
    v: SHOWCASE_VERSION,
    builtAt: raw.builtAt,
    bundle: { version: bundle.version, trials: bundle.trials, builtAt: bundle.builtAt },
    patient: { id: patient.id, name: patient.name, facts: patient.facts, groups },
    stats,
    trials: arr(raw.trials, 24).map(trial).filter(present),
    screening,
    evidence,
    topFact,
    ledger: arr(raw.ledger, 8).map(ledgerEntry).filter(present),
    phases: arr(raw.phases, PHASES.length).filter(count),
  };
}
