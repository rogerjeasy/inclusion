// Pre-visit agenda items (Visit Loop, GRAND-PRIZE-STRATEGY §4 ★3). Every feature that has something
// worth raising at the next visit exports items of exactly this shape: Daily Pulse (symptoms),
// Results Before the Call (results flagged for questions) and Visit Loop itself (open unknowns and
// doors). The agenda is ranked by deterministic code (rankAgenda), never by a model.
//
// Conventions for `params` (the UI formats them before filling the message's {placeholders}):
//   fact     a facts-onc-1 ID, shown as the fact's translated name
//   date     an ISO date (YYYY-MM-DD), shown in the reader's language
//   settles  how many trials the answer would settle (a number); also a ranking key
//   count    any other number, shown with Intl
//   anything else is shown as it is (an NCT ID, a drug name)
import type { MessageKey } from '../i18n/translate';
import type { CalendarEntry, FactImpact, IsoDate, NearMiss, ScreeningResults } from '../../domain';
import type { PatientState } from './state';

export type AgendaKind = 'symptom' | 'result' | 'unknown' | 'door';

/**
 * Clinical urgency, from the contributing feature's deterministic rules:
 * 3 call the care team now (a red flag; shown first, not left for the visit),
 * 2 raise at this visit, time-sensitive (an amber symptom, a door that closes before a first dose),
 * 1 worth asking (an unknown that settles trials, a result to discuss),
 * 0 for information (a date when a trial may open).
 */
export type AgendaUrgency = 0 | 1 | 2 | 3;

export interface AgendaContribution {
  /** Stable and unique across features, e.g. "unknown:lvef_percent" or "symptom:fever". */
  readonly id: string;
  readonly kind: AgendaKind;
  readonly urgency: AgendaUrgency;
  /** A catalog key; its {placeholders} are filled from `params`. */
  readonly messageKey: MessageKey;
  readonly params: Readonly<Record<string, string | number>>;
  /** Where the item came from, for the Evidence Trail (e.g. "oneFactAway/lvef_percent"). */
  readonly sourceRef: string;
}

/** The screening insights a contributor may read (PatientInsights, from PatientProvider). */
export interface AgendaInsights {
  readonly results: ScreeningResults;
  readonly impacts: readonly FactImpact[];
  readonly calendar: readonly CalendarEntry[];
  readonly nearMisses: readonly NearMiss[];
}

/** What a contributor may read: the patient's private state and the screening insights. */
export interface AgendaContext {
  readonly state: PatientState;
  readonly insights: AgendaInsights | null;
  readonly today: IsoDate;
}

/** One feature's contributions to the agenda. Pure and synchronous; must not throw. */
export type AgendaContributor = (ctx: AgendaContext) => readonly AgendaContribution[];

const KIND_ORDER: Readonly<Record<AgendaKind, number>> = {
  symptom: 0,
  unknown: 1,
  result: 2,
  door: 3,
};

/** The "trials settled" count of an item (One Fact Away), 0 when it has none. */
export const settlesOf = (c: AgendaContribution): number =>
  typeof c.params.settles === 'number' && Number.isFinite(c.params.settles) ? c.params.settles : 0;

/** Plain code-unit order, identical on every platform (no locale collation). */
const byCodeUnits = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const isUrgency = (u: unknown): u is AgendaUrgency => u === 0 || u === 1 || u === 2 || u === 3;

/**
 * The agenda order (conformance: packages/conformance/visits/agenda-ranking.json): clinical urgency
 * first, then how many trials an answer settles, then symptoms before unknowns before results
 * flagged for questions before doors, then the ID. Duplicate IDs keep the most urgent item.
 * Items with an invalid urgency or kind are dropped (a contributor's mistake never reorders others).
 */
export function rankAgenda(items: readonly AgendaContribution[], max = 20): AgendaContribution[] {
  const best = new Map<string, AgendaContribution>();
  for (const c of items) {
    if (!isUrgency(c.urgency) || !(c.kind in KIND_ORDER) || c.id === '') continue;
    const prev = best.get(c.id);
    if (!prev || c.urgency > prev.urgency) best.set(c.id, c);
  }
  return [...best.values()]
    .sort(
      (a, b) =>
        b.urgency - a.urgency ||
        settlesOf(b) - settlesOf(a) ||
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        byCodeUnits(a.id, b.id),
    )
    .slice(0, max);
}
