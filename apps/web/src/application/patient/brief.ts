// Oncologist Brief (CARE-01, CARE-04) and the Round-Trip answers (CARE-03). Built on the device from
// confirmed facts and the screening results; the template is deterministic. The same structure is
// printed, and (encrypted, CARE-02) shared with the care team.
import {
  factDef,
  haversineKm,
  type CalendarEntry,
  type CriteriaProgram,
  type FactImpact,
  type Group,
  type ScreeningResults,
  symptomStory,
  type CheckIn,
  type SymptomStory,
} from '../../domain';
import type { DocumentKind, FactMethod, FactStore } from '../../records/facts';
import type { AgendaContribution } from './agendaContribution';
import type { DoorCheckSummary } from './doorCheck';
import { parseKeepDoorsOpen, type KeepDoorsOpenBrief } from '../crossroads/briefSection';

export const BRIEF_VERSION = 1;

export interface BriefFact {
  readonly id: string;
  readonly value: string | number | boolean | readonly string[];
  readonly qualifier?: string;
  readonly observedAt?: string;
  readonly source: DocumentKind;
  readonly method: FactMethod;
  readonly quote?: string;
}

export interface BriefTrial {
  readonly nctId: string;
  readonly title: string;
  readonly group: Group;
  readonly phase: readonly string[];
  readonly distanceKm: number | null;
  readonly site?: {
    readonly facility: string;
    readonly city: string;
    readonly state?: string;
    readonly phone?: string;
  };
  /** Registry wording of the criteria still open. */
  readonly open: readonly string[];
  /** How many rules are met and how many are still open (criteria status). */
  readonly criteria?: { readonly met: number; readonly open: number; readonly total: number };
  /** Up to three recruiting sites, nearest first when a location is known. */
  readonly nearby?: readonly {
    readonly facility: string;
    readonly city: string;
    readonly state?: string;
    readonly phone?: string;
    readonly km: number | null;
  }[];
}

export interface BriefQuestion {
  readonly fact: string;
  /** The records disagree about this fact (REC-10): which value is right now? */
  readonly disputed?: boolean;
  /** Trials this fact would settle (One Fact Away), or 0 for a fact that is open in `openIn` trials. */
  readonly settles: number;
  /** Trials that still need a conversation where this fact is unknown. */
  readonly openIn?: number;
}

/**
 * Questions for the care team (CARE-04): first the facts that would settle trials (One Fact Away),
 * then other unknown facts that open criteria of Needs-a-conversation trials rely on, by how many
 * trials they come up in. Only facts with a catalog entry the care team can answer.
 */
export function careTeamQuestions(
  results: ScreeningResults,
  impacts: readonly FactImpact[],
  known: ReadonlySet<string>,
  max = 10,
  disputed: readonly string[] = [],
): BriefQuestion[] {
  const out: BriefQuestion[] = impacts.map((i) => ({ fact: i.fact, settles: i.settles }));
  // Records that disagree come next (REC-10): the care team says which value is right.
  for (const fact of disputed)
    if (!out.some((q) => q.fact === fact)) out.push({ fact, settles: 0, disputed: true });
  const seen = new Set(out.map((q) => q.fact));
  const counts = new Map<string, number>();
  for (const t of results.trials) {
    if (t.group !== 'NEEDS_CONVERSATION') continue;
    const facts = new Set(
      t.criteria
        .filter((c) => c.outcome === 'OPEN')
        .flatMap((c) => [...c.unknownFacts, ...(c.source === 'SOFT' ? c.facts : [])]),
    );
    for (const f of facts)
      if (!known.has(f) && !seen.has(f) && factDef(f)?.kind !== 'set')
        counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const rest = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (factDef(a[0])?.n ?? 0) - (factDef(b[0])?.n ?? 0))
    .map(([fact, n]) => ({ fact, settles: 0, openIn: n }));
  return [...out, ...rest].slice(0, max);
}

/** One fact the records disagree about, with every value and its date (REC-10). */
export interface BriefDispute {
  readonly fact: string;
  /** The value in use now (confirmed), if the patient chose one. */
  readonly current?: BriefFact['value'];
  readonly values: readonly {
    readonly value: BriefFact['value'];
    readonly date?: string;
    readonly source: DocumentKind;
  }[];
}

export interface Brief {
  readonly v: typeof BRIEF_VERSION;
  readonly createdAt: string;
  readonly facts: readonly BriefFact[];
  readonly trials: readonly BriefTrial[];
  readonly questions: readonly BriefQuestion[];
  readonly calendar: readonly { readonly nctId: string; readonly date: string }[];
  readonly doorChecks: readonly DoorCheckSummary[];
  readonly bundleVersion: number | null;
  /** Facts whose records disagree (REC-10). Optional: older briefs have none. */
  readonly disputes?: readonly BriefDispute[];
  /** Crossroads: the Keep-doors-open brief. Optional: older briefs have none. */
  readonly crossroads?: KeepDoorsOpenBrief;
  /** Visit Loop: the pre-visit agenda, ranked on the device. Optional: older briefs have none. */
  readonly agenda?: readonly BriefAgendaItem[];
  /** Visit Loop: the date of the visit the agenda is for. */
  readonly visitDate?: string;
}

/** One agenda line as the care team reads it: a catalog key and its values (no free text). */
export type BriefAgendaItem = Pick<
  AgendaContribution,
  'id' | 'kind' | 'urgency' | 'messageKey' | 'params'
>;

/** What Visit Loop adds to a shared brief. */
export interface BriefExtras {
  readonly agenda?: readonly AgendaContribution[];
  readonly visitDate?: string;
}

export function withAgenda(brief: Brief, extra: BriefExtras | undefined): Brief {
  if (!extra) return brief;
  const agenda = (extra.agenda ?? [])
    .slice(0, 20)
    .map(({ id, kind, urgency, messageKey, params }) => ({
      id,
      kind,
      urgency,
      messageKey,
      params,
    }));
  return {
    ...brief,
    ...(agenda.length > 0 && { agenda }),
    ...(extra.visitDate !== undefined && { visitDate: extra.visitDate }),
  };
}

const AGENDA_KINDS: readonly string[] = ['symptom', 'result', 'unknown', 'door'];

/** Narrows decrypted agenda items: catalog-shaped keys, short scalar values, nothing else. */
export function parseAgenda(raw: unknown): BriefAgendaItem[] {
  if (!Array.isArray(raw)) return [];
  const out: BriefAgendaItem[] = [];
  for (const x of raw.slice(0, 20)) {
    if (typeof x !== 'object' || x === null) continue;
    const { id, kind, urgency, messageKey, params } = x as Record<string, unknown>;
    if (
      typeof id !== 'string' ||
      typeof kind !== 'string' ||
      !AGENDA_KINDS.includes(kind) ||
      (urgency !== 0 && urgency !== 1 && urgency !== 2 && urgency !== 3) ||
      typeof messageKey !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_.]{0,80}$/.test(messageKey) ||
      typeof params !== 'object' ||
      params === null
    )
      continue;
    const p: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(params).slice(0, 8)) {
      if (!/^\w{1,20}$/.test(k)) continue;
      if (typeof v === 'number' && Number.isFinite(v)) p[k] = v;
      else if (typeof v === 'string') p[k] = v.slice(0, 80);
    }
    out.push({
      id: id.slice(0, 80),
      kind: kind as BriefAgendaItem['kind'],
      urgency,
      messageKey: messageKey as BriefAgendaItem['messageKey'],
      params: p,
    });
  }
  return out;
  /** Daily Pulse: the last seven days of check-ins (the weekly Symptom Story), when there are any. */
  readonly symptomStory?: SymptomStory;
}

export interface BriefInput {
  readonly facts: FactStore;
  readonly results: ScreeningResults;
  readonly programs: readonly CriteriaProgram[];
  readonly impacts: readonly FactImpact[];
  readonly calendar: readonly CalendarEntry[];
  readonly doorChecks: readonly DoorCheckSummary[];
  readonly createdAt: string;
  readonly bundleVersion: number | null;
  /** Trials to include: Possible match and Needs a conversation, at most this many. */
  readonly maxTrials?: number;
  /** The patient's location (from their ZIP code), for the nearby sites. */
  readonly near?: { readonly lat: number; readonly lon: number } | null;
  /** The Crossroads table the patient added to the brief. */
  readonly crossroads?: KeepDoorsOpenBrief | undefined;
  /** Daily Pulse check-ins and the device's local date, for the Symptom Story section. */
  readonly pulse?: { readonly checkins: readonly CheckIn[]; readonly today: string };
}

/** Facts the records disagree about, open or already chosen (REC-10). */
export function briefDisputes(facts: FactStore): BriefDispute[] {
  return Object.values(facts)
    .filter((f) => (f.conflicts?.length ?? 0) > 0 || (f.disputed?.length ?? 0) > 0)
    .sort((a, b) => (factDef(a.id)?.n ?? 0) - (factDef(b.id)?.n ?? 0))
    .map((f) => {
      const all = [f, ...(f.conflicts ?? []), ...(f.disputed ?? [])];
      return {
        fact: f.id,
        ...(f.status === 'CONFIRMED' && { current: f.value }),
        values: all.slice(0, 4).map((c) => ({
          value: c.value,
          source: c.source.document,
          ...((c.observedAt ?? c.source.date) !== undefined && {
            date: (c.observedAt ?? c.source.date) as string,
          }),
        })),
      };
    });
}

export function buildBrief(input: BriefInput): Brief {
  const byId = new Map(input.programs.map((p) => [p.nctId, p]));
  const disputes = briefDisputes(input.facts);
  const facts: BriefFact[] = Object.values(input.facts)
    .filter((f) => f.status === 'CONFIRMED')
    .sort((a, b) => (factDef(a.id)?.n ?? 0) - (factDef(b.id)?.n ?? 0))
    .map((f) => ({
      id: f.id,
      value: f.value,
      source: f.source.document,
      method: f.method,
      ...(f.qualifier !== undefined && { qualifier: f.qualifier }),
      ...(f.observedAt !== undefined && { observedAt: f.observedAt }),
      ...(f.source.quote !== undefined && { quote: f.source.quote.slice(0, 200) }),
    }));
  const trials: BriefTrial[] = input.results.trials
    .filter((t) => t.group !== 'NOT_A_MATCH')
    .slice(0, input.maxTrials ?? 15)
    .flatMap((t) => {
      const p = byId.get(t.nctId);
      if (!p) return [];
      const site = t.nearestSite !== null ? p.sites[t.nearestSite] : undefined;
      const openIds = new Set([...t.openKey, ...t.openOther]);
      return [
        {
          nctId: t.nctId,
          title: p.title,
          group: t.group,
          phase: p.phase,
          distanceKm: t.distanceKm,
          ...(site && {
            site: {
              facility: site.facility,
              city: site.city,
              ...(site.state !== undefined && { state: site.state }),
              ...(site.contact?.phone !== undefined && { phone: site.contact.phone }),
            },
          }),
          open: t.criteria
            .filter((c) => openIds.has(c.id))
            .slice(0, 6)
            .map((c) => c.span),
          criteria: {
            met: t.criteria.filter((c) => c.outcome === 'PASS').length,
            open: t.criteria.filter((c) => c.outcome === 'OPEN').length,
            total: t.criteria.length,
          },
          nearby: p.sites
            .filter((s) => s.status === 'RECRUITING')
            .map((s) => ({
              s,
              km: input.near ? haversineKm(input.near.lat, input.near.lon, s.lat, s.lon) : null,
            }))
            .sort((a, b) => (a.km ?? 0) - (b.km ?? 0))
            .slice(0, 3)
            .map(({ s, km }) => ({
              facility: s.facility,
              city: s.city,
              ...(s.state !== undefined && { state: s.state }),
              ...(s.contact?.phone !== undefined && { phone: s.contact.phone }),
              km: km === null ? null : Math.round(km),
            })),
        },
      ];
    });
  return {
    v: BRIEF_VERSION,
    createdAt: input.createdAt,
    facts,
    trials,
    questions: careTeamQuestions(
      input.results,
      input.impacts,
      new Set(
        Object.values(input.facts)
          .filter((f) => f.status === 'CONFIRMED')
          .map((f) => f.id),
      ),
      10,
      disputes.map((d) => d.fact),
    ),
    calendar: input.calendar.slice(0, 10).map((c) => ({ nctId: c.nctId, date: c.date })),
    doorChecks: input.doorChecks.slice(0, 3),
    bundleVersion: input.bundleVersion,
    ...(disputes.length > 0 && { disputes }),
    ...(input.crossroads !== undefined && { crossroads: input.crossroads }),
    ...storyOf(input.pulse),
  };
}

function storyOf(pulse: BriefInput['pulse']): { symptomStory?: SymptomStory } {
  if (!pulse || pulse.checkins.length === 0) return {};
  const story = symptomStory(pulse.checkins, pulse.today);
  return story.logged > 0 ? { symptomStory: story } : {};
}

/** A decrypted Symptom Story, or undefined when it doesn't have the expected shape. */
function parseStory(raw: unknown): SymptomStory | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const s = raw as Partial<SymptomStory>;
  return typeof s.from === 'string' &&
    typeof s.to === 'string' &&
    Array.isArray(s.days) &&
    Array.isArray(s.symptoms) &&
    typeof s.logged === 'number' &&
    typeof s.red === 'number' &&
    typeof s.amber === 'number' &&
    typeof s.temperature === 'object' &&
    s.temperature !== null &&
    Array.isArray(s.temperature.values)
    ? (s as SymptomStory)
    : undefined;
}

/** Narrows a decrypted brief (the viewer trusts nothing it decrypts). */
export function parseBrief(raw: unknown): Brief | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const b = raw as Partial<Brief>;
  if (
    b.v !== BRIEF_VERSION ||
    !Array.isArray(b.facts) ||
    !Array.isArray(b.trials) ||
    !Array.isArray(b.questions)
  )
    return null;
  return {
    v: BRIEF_VERSION,
    createdAt: typeof b.createdAt === 'string' ? b.createdAt : '',
    facts: b.facts,
    trials: b.trials,
    questions: b.questions,
    calendar: Array.isArray(b.calendar) ? b.calendar : [],
    doorChecks: Array.isArray(b.doorChecks) ? b.doorChecks : [],
    bundleVersion: typeof b.bundleVersion === 'number' ? b.bundleVersion : null,
    ...(Array.isArray(b.disputes) && { disputes: b.disputes }),
    ...withCrossroads(b.crossroads),
    ...(Array.isArray(b.agenda) && { agenda: parseAgenda(b.agenda) }),
    ...(typeof b.visitDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(b.visitDate) && { visitDate: b.visitDate }),
    ...(parseStory(b.symptomStory) !== undefined && {
      symptomStory: parseStory(b.symptomStory) as SymptomStory,
    }),
  };
}

function withCrossroads(raw: unknown): { crossroads?: KeepDoorsOpenBrief } {
  const c = parseKeepDoorsOpen(raw);
  return c ? { crossroads: c } : {};
}

// ---------- Round-Trip answers (CARE-03) ----------

export interface CareTeamAnswer {
  readonly fact: string;
  /** The value as the clinician chose it, validated against facts-onc-1 before it is offered. */
  readonly value: string | number | boolean;
  readonly observedAt?: string;
}

export interface CareTeamReply {
  readonly v: 1;
  readonly answers: readonly CareTeamAnswer[];
  readonly note?: string;
  readonly answeredAt: string;
}

/** Validates one answer against the fact catalog: an answer that doesn't fit is dropped. */
export function validAnswer(a: unknown): CareTeamAnswer | null {
  if (typeof a !== 'object' || a === null) return null;
  const { fact, value, observedAt } = a as Record<string, unknown>;
  if (typeof fact !== 'string') return null;
  const def = factDef(fact);
  if (!def) return null;
  const date =
    typeof observedAt === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(observedAt)
      ? observedAt
      : undefined;
  const out = (v: string | number | boolean): CareTeamAnswer => ({
    fact,
    value: v,
    ...(date && { observedAt: date }),
  });
  switch (def.kind) {
    case 'enum':
      return typeof value === 'string' && def.domain.includes(value) ? out(value) : null;
    case 'boolean':
      return typeof value === 'boolean' ? out(value) : null;
    case 'integer':
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return null;
      if (def.kind === 'integer' && !Number.isInteger(value)) return null;
      if (def.minimum !== null && value < def.minimum) return null;
      if (def.maximum !== null && value > def.maximum) return null;
      return out(value);
    }
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? out(value) : null;
    case 'set':
      return null;
  }
}

export function parseReply(raw: unknown): CareTeamReply | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || !Array.isArray(r.answers)) return null;
  const answers = r.answers
    .map(validAnswer)
    .filter((a): a is CareTeamAnswer => a !== null)
    .slice(0, 40);
  return {
    v: 1,
    answers,
    answeredAt: typeof r.answeredAt === 'string' ? r.answeredAt : '',
    ...(typeof r.note === 'string' && r.note.trim() !== '' && { note: r.note.slice(0, 1000) }),
  };
}
