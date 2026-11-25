// Crossroads scenarios: the two to four paths the patient builds, the defaults
// offered from today's results, and the saved copies kept in the encrypted vault. Pure helpers.
import {
  factDef,
  stopMonths,
  type CrossroadsPath,
  type CrossroadsPathKind,
  type ScreeningResults,
  type CalendarEntry,
} from '../../domain';

export const MIN_PATHS = 2;
export const MAX_PATHS = 4;
export const DEFAULT_STOP_MONTHS = 6;
/** The horizons offered for "if this path stops working after N months". */
export const STOP_CHOICES = [3, 6, 12] as const;
export const MAX_SAVED_SCENARIOS = 10;
const LETTERS = ['A', 'B', 'C', 'D'] as const;
const KINDS: readonly CrossroadsPathKind[] = ['THERAPY', 'TRIAL', 'TRIAL_ON_DATE', 'WATCH'];

/** A path as the patient built it. `label` is the drug name they typed or picked, if any. */
export interface PathSpec {
  readonly kind: CrossroadsPathKind;
  readonly therapyClass?: string;
  readonly nctId?: string;
  readonly label?: string;
}

export interface CrossroadsScenario {
  readonly id: string;
  readonly name: string;
  readonly savedAt: string;
  readonly stopAfterMonths: number;
  readonly paths: readonly PathSpec[];
}

/** The letter each path is shown and cited with: A, B, C, D in order. */
export const pathLetter = (index: number): string => LETTERS[index] ?? String(index + 1);

/** The engine's paths, lettered in order. At most MAX_PATHS. */
export function toEnginePaths(specs: readonly PathSpec[]): CrossroadsPath[] {
  return specs.slice(0, MAX_PATHS).map((s, i) => ({
    id: pathLetter(i),
    kind: s.kind,
    ...(s.therapyClass !== undefined && { therapyClass: s.therapyClass }),
    ...(s.nctId !== undefined && { nctId: s.nctId }),
  }));
}

/** A path is complete when it names what it needs: a class, or a trial. */
export function isComplete(s: PathSpec): boolean {
  if (s.kind === 'WATCH') return true;
  if (s.kind === 'THERAPY') return typeof s.therapyClass === 'string' && s.therapyClass !== '';
  return typeof s.nctId === 'string' && s.nctId !== '';
}

export const canCompare = (specs: readonly PathSpec[]): boolean =>
  specs.length >= MIN_PATHS && specs.length <= MAX_PATHS && specs.every(isComplete);

export function addPath(specs: readonly PathSpec[], spec: PathSpec): PathSpec[] {
  return specs.length >= MAX_PATHS ? [...specs] : [...specs, spec];
}

export function removePath(specs: readonly PathSpec[], index: number): PathSpec[] {
  return specs.filter((_, i) => i !== index);
}

export function replacePath(specs: readonly PathSpec[], index: number, spec: PathSpec): PathSpec[] {
  return specs.map((s, i) => (i === index ? spec : s));
}

export interface DefaultsInput {
  readonly results: ScreeningResults;
  readonly calendar: readonly CalendarEntry[];
  /** A therapy named in the synthetic patient's story (demo only); never chosen by the app. */
  readonly therapy?: { readonly therapyClass: string; readonly label: string } | null;
  /** The other standard option the same synthetic story names (demo only), as a second path. */
  readonly comparator?: { readonly therapyClass: string; readonly label: string } | null;
}

/**
 * Sensible starting paths, never a suggestion of what to choose: a therapy path (the class is left
 * for the patient to pick, unless a demo story names one, and then the story's other option too),
 * the top possible match today, the first Eligibility Calendar door, and waiting. Two to four
 * paths; with a demo's second therapy, the calendar door gives way so waiting stays in the table.
 */
export function defaultPaths(input: DefaultsInput): PathSpec[] {
  const out: PathSpec[] = [
    input.therapy
      ? { kind: 'THERAPY', therapyClass: input.therapy.therapyClass, label: input.therapy.label }
      : { kind: 'THERAPY' },
  ];
  if (input.therapy && input.comparator)
    out.push({
      kind: 'THERAPY',
      therapyClass: input.comparator.therapyClass,
      label: input.comparator.label,
    });
  const byId = new Map(input.results.trials.map((t) => [t.nctId, t]));
  const top =
    input.results.ranking.find((id) => byId.get(id)?.group === 'POSSIBLE_MATCH') ??
    input.results.ranking[0];
  if (top) out.push({ kind: 'TRIAL', nctId: top });
  const door = input.calendar.find((c) => c.nctId !== top);
  if (door && out.length < MAX_PATHS - 1) out.push({ kind: 'TRIAL_ON_DATE', nctId: door.nctId });
  out.push({ kind: 'WATCH' });
  return out.slice(0, MAX_PATHS);
}

/** A standard treatment the patient already looked at (Door Check), to open Crossroads on. */
export interface TherapySeed {
  readonly therapyClass: string;
  readonly label: string;
}

/**
 * The starting paths with the patient's own treatment as path A: the drug they checked in Door
 * Check leads, and a therapy path it would duplicate (same class, or no class picked yet) gives
 * way. When that makes one path too many, the last other therapy path gives way, so the trial and
 * waiting stay to compare against. Nothing is ranked or chosen for the patient.
 */
export function withTherapy(paths: readonly PathSpec[], seed: TherapySeed): PathSpec[] {
  const lead: PathSpec = { kind: 'THERAPY', therapyClass: seed.therapyClass, label: seed.label };
  const out = [
    lead,
    ...paths.filter(
      (p) =>
        p.kind !== 'THERAPY' ||
        (p.therapyClass !== undefined && p.therapyClass !== seed.therapyClass),
    ),
  ];
  if (out.length > MAX_PATHS) {
    const last = out.findLastIndex((p, i) => i > 0 && p.kind === 'THERAPY');
    if (last > 0) out.splice(last, 1);
  }
  return out.slice(0, MAX_PATHS);
}

/**
 * What Door Check hands to Crossroads (router state, never the URL), checked like a vault read:
 * a known drug type and a short label, or nothing.
 */
export function parseTherapySeed(raw: unknown): TherapySeed | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const classes = factDef('prior_therapy_classes')?.domain ?? [];
  if (typeof r.therapyClass !== 'string' || !classes.includes(r.therapyClass)) return null;
  const label = typeof r.label === 'string' && r.label.trim() ? r.label.trim().slice(0, 80) : null;
  return { therapyClass: r.therapyClass, label: label ?? r.therapyClass };
}

/**
 * The therapy a demo's synthetic story names at progression. Only for the demo patients: Rosa's
 * oncologist mentions sacituzumab govitecan (a topoisomerase-I ADC) in her synthetic story.
 */
export const DEMO_THERAPY: Readonly<
  Record<string, { readonly therapyClass: string; readonly label: string }>
> = {
  rosa: { therapyClass: 'ADC_TOPO1', label: 'Sacituzumab govitecan' },
  daniel: { therapyClass: 'PLATINUM', label: 'Carboplatin' },
  mei: { therapyClass: 'ADC_TOPO1', label: 'Trastuzumab deruxtecan' },
};

/**
 * The other standard option each demo story weighs against it, so the demo opens on a real
 * crossroads: the comparator arms of the trials behind those options (public NCI PDQ summaries).
 * Mei: trastuzumab deruxtecan or trastuzumab emtansine (DESTINY-Breast03, NCT03529110). Rosa:
 * sacituzumab govitecan or eribulin, a chemotherapy of physician's choice (ASCENT, NCT02574455).
 * Daniel's story names one option only (his table keeps the calendar door).
 */
export const DEMO_COMPARATOR: Readonly<
  Record<string, { readonly therapyClass: string; readonly label: string }>
> = {
  rosa: { therapyClass: 'CHEMOTHERAPY', label: 'Eribulin' },
  mei: { therapyClass: 'ADC_OTHER', label: 'Trastuzumab emtansine' },
};

// ---------- the vault copy (trusts nothing it reads back) ----------

const NCT = /^NCT\d{8}$/;

function parseSpec(raw: unknown): PathSpec | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.kind !== 'string' || !KINDS.includes(r.kind as CrossroadsPathKind)) return null;
  const kind = r.kind as CrossroadsPathKind;
  const classes = factDef('prior_therapy_classes')?.domain ?? [];
  const cls =
    typeof r.therapyClass === 'string' && classes.includes(r.therapyClass)
      ? r.therapyClass
      : undefined;
  const nct = typeof r.nctId === 'string' && NCT.test(r.nctId) ? r.nctId : undefined;
  const label = typeof r.label === 'string' ? r.label.slice(0, 80) : undefined;
  return {
    kind,
    ...(cls !== undefined && kind !== 'WATCH' && { therapyClass: cls }),
    ...(nct !== undefined && kind !== 'WATCH' && kind !== 'THERAPY' && { nctId: nct }),
    ...(label !== undefined && kind === 'THERAPY' && { label }),
  };
}

export function parseScenario(raw: unknown): CrossroadsScenario | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.savedAt !== 'string' || !Array.isArray(r.paths))
    return null;
  const paths = r.paths
    .map(parseSpec)
    .filter((p): p is PathSpec => p !== null)
    .slice(0, MAX_PATHS);
  if (paths.length < MIN_PATHS) return null;
  return {
    id: r.id.slice(0, 64),
    name: typeof r.name === 'string' ? r.name.slice(0, 80) : '',
    savedAt: r.savedAt,
    stopAfterMonths: stopMonths(
      typeof r.stopAfterMonths === 'number' ? r.stopAfterMonths : DEFAULT_STOP_MONTHS,
    ),
    paths,
  };
}

export function parseScenarios(raw: unknown): CrossroadsScenario[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseScenario)
    .filter((s): s is CrossroadsScenario => s !== null)
    .slice(0, MAX_SAVED_SCENARIOS);
}

/** Newest first; a scenario saved again with the same id replaces the old copy. */
export function saveScenario(
  list: readonly CrossroadsScenario[],
  s: CrossroadsScenario,
): CrossroadsScenario[] {
  return [s, ...list.filter((x) => x.id !== s.id)].slice(0, MAX_SAVED_SCENARIOS);
}
