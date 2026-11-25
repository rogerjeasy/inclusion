// The Crossroads comparison table: one column per path, one row per measure, every cell with a
// stable ID ("B.closed") that the screen, the narrative and the brief cite. Built only from the
// simulator's output and the trials' public Burden Profile. No ranking, no score, no "best".
import type {
  BurdenItem,
  CriteriaProgram,
  CrossroadsOutcome,
  CrossroadsPathKind,
  CrossroadsResult,
  CrossroadsStatus,
} from '../../domain';
import type { PathSpec } from './scenario';

export const CELL_ROWS = [
  'open',
  'closed',
  'after',
  'dates',
  'start',
  'stop',
  'visits',
  'trip',
  'travel',
  'distance',
  'biopsy',
  'placebo',
] as const;
export type CellRow = (typeof CELL_ROWS)[number];

/** One table cell. `value` is the canonical text a narrative sentence may quote (numbers, dates). */
export interface Cell {
  readonly id: string;
  readonly row: CellRow;
  readonly value: string | null;
}

export interface DoorRef {
  readonly nctId: string;
  readonly title: string;
  /** Registry wording of the rules responsible (closed doors). */
  readonly spans: readonly string[];
}

export interface DatedDoor {
  readonly nctId: string;
  readonly title: string;
  readonly date: string;
}

export interface PathColumn {
  readonly letter: string;
  readonly kind: CrossroadsPathKind;
  readonly status: CrossroadsStatus;
  /** What the path is: the drug the patient named, else the class; or the trial. */
  readonly label: string | null;
  readonly therapyClass: string | null;
  readonly nctId: string | null;
  readonly trialTitle: string | null;
  readonly outcome: CrossroadsOutcome;
  readonly closed: readonly DoorRef[];
  readonly stillOpen: readonly DoorRef[];
  readonly opened: readonly DoorRef[];
  readonly opensOn: readonly DatedDoor[];
  /** The path's own trial's Burden Profile (empty for therapy and waiting). */
  readonly burden: readonly BurdenItem[];
  readonly cells: Readonly<Record<CellRow, Cell>>;
}

export interface ComparisonTable {
  readonly now: string;
  readonly stopAfterMonths: number;
  readonly openNow: number;
  readonly columns: readonly PathColumn[];
}

const burdenValue = (p: CriteriaProgram | undefined, item: string): string | null =>
  p?.burden.find((b) => b.item === item)?.value ?? null;

export function buildTable(
  result: CrossroadsResult,
  specs: readonly PathSpec[],
  programs: ReadonlyMap<string, CriteriaProgram>,
): ComparisonTable {
  const title = (id: string) => programs.get(id)?.title ?? id;
  const ref = (id: string, criteria: readonly string[] = []): DoorRef => {
    const p = programs.get(id);
    return {
      nctId: id,
      title: title(id),
      spans: (p?.hard ?? []).filter((h) => criteria.includes(h.id)).map((h) => h.span),
    };
  };
  const columns = result.paths.map((o, i): PathColumn => {
    const spec = specs[i];
    const own = o.nctId === null ? undefined : programs.get(o.nctId);
    const ok = o.status === 'OK';
    const after = o.stillOpen.length + o.opened.length;
    const travel = o.travel;
    const cell = (row: CellRow, value: string | number | null): Cell => ({
      id: `${o.pathId}.${row}`,
      row,
      value: value === null ? null : String(value),
    });
    const visits = travel?.visitsPerMonthTenths ?? null;
    return {
      letter: o.pathId,
      kind: o.kind,
      status: o.status,
      label:
        o.kind === 'THERAPY'
          ? (spec?.label ?? o.therapyClass ?? spec?.therapyClass ?? null)
          : o.kind === 'WATCH'
            ? null
            : o.nctId,
      therapyClass: o.therapyClass,
      nctId: o.nctId,
      trialTitle: own?.title ?? null,
      outcome: o,
      closed: o.closed.map((d) => ref(d.nctId, d.criteria)),
      stillOpen: o.stillOpen.map((id) => ref(id)),
      opened: o.opened.map((d) => ref(d.nctId)),
      opensOn: o.opensOn.map((d) => ({ nctId: d.nctId, title: title(d.nctId), date: d.date })),
      burden: own?.burden ?? [],
      cells: {
        open: cell('open', o.openNow.length),
        closed: cell('closed', ok ? o.closed.length : null),
        after: cell('after', ok ? after : null),
        dates: cell('dates', ok ? o.opensOn.length : null),
        start: cell('start', o.startDate),
        stop: cell('stop', o.stopDate),
        visits: cell('visits', visits === null ? null : (visits / 10).toFixed(1)),
        trip: cell('trip', travel?.roundTripMinutes ?? null),
        travel: cell('travel', travel?.monthlyMinutes ?? null),
        distance: cell('distance', travel ? Math.round(travel.km) : null),
        biopsy: cell('biopsy', burdenValue(own, 'NEW_BIOPSY')),
        placebo: cell('placebo', burdenValue(own, 'PLACEBO')),
      },
    };
  });
  return {
    now: result.now,
    stopAfterMonths: result.stopAfterMonths,
    openNow: result.openNow.length,
    columns,
  };
}

/** Every cell of the table, by ID. */
export function cellIndex(table: ComparisonTable): Map<string, Cell> {
  const out = new Map<string, Cell>();
  for (const c of table.columns)
    for (const row of CELL_ROWS) out.set(c.cells[row].id, c.cells[row]);
  return out;
}
