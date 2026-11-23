// Crossroads for the screen: today's confirmed facts and trial list from the patient workspace,
// the simulator run over a set of paths, and the comparison table. Deterministic and offline;
// recomputed whenever the facts, the trial list or the paths change.
import { useCallback, useMemo } from 'react';
import { crossroads, type ScreenInput } from '../../domain';
import { engineFacts } from '../../records/facts';
import { useSettings } from '../config';
import { usePatient } from '../patient/PatientProvider';
import {
  buildTable,
  canCompare,
  DEMO_COMPARATOR,
  DEMO_THERAPY,
  defaultPaths,
  parseScenarios,
  toEnginePaths,
  type ComparisonTable,
  type CrossroadsScenario,
  type PathSpec,
} from './core';

export interface CrossroadsApi {
  /** False until the patient has confirmed facts and the trial list is loaded. */
  readonly ready: boolean;
  /** Starting paths from today's possible matches and calendar doors. */
  readonly defaults: readonly PathSpec[];
  readonly scenarios: readonly CrossroadsScenario[];
  /** The table for these paths, or null when they can't be compared yet. */
  compare(paths: readonly PathSpec[], stopAfterMonths: number): ComparisonTable | null;
  /** Trials the patient can pick for a trial path: open today, in ranked order. */
  readonly openTrials: readonly string[];
  /** Trials with an Eligibility Calendar date, for "from its calendar date". */
  readonly calendarTrials: readonly { readonly nctId: string; readonly date: string }[];
}

export function useCrossroads(): CrossroadsApi {
  const { state, insights, programs, programsById, now, isDemo } = usePatient();
  const settings = useSettings();
  const facts = useMemo(() => engineFacts(state.facts), [state.facts]);
  const input: ScreenInput | null = useMemo(
    () =>
      insights
        ? {
            facts,
            trials: programs,
            profile: state.travel
              ? { lat: state.travel.lat, lon: state.travel.lon, radiusKm: state.travel.radiusKm }
              : null,
            verdicts: state.verdicts,
            now,
            config: { shortlistSize: settings.shortlistSize },
          }
        : null,
    [insights, facts, programs, state.travel, state.verdicts, now, settings.shortlistSize],
  );
  const defaults = useMemo(
    () =>
      insights
        ? defaultPaths({
            results: insights.results,
            calendar: insights.calendar,
            therapy: isDemo && state.sampleId ? (DEMO_THERAPY[state.sampleId] ?? null) : null,
            comparator:
              isDemo && state.sampleId ? (DEMO_COMPARATOR[state.sampleId] ?? null) : null,
          })
        : [],
    [insights, isDemo, state.sampleId],
  );
  const scenarios = useMemo(() => parseScenarios(state.crossroads), [state.crossroads]);
  const compare = useCallback(
    (paths: readonly PathSpec[], stopAfterMonths: number): ComparisonTable | null => {
      if (!input || !canCompare(paths)) return null;
      try {
        return buildTable(
          crossroads(input, toEnginePaths(paths), { stopAfterMonths }),
          paths,
          programsById,
        );
      } catch {
        return null;
      }
    },
    [input, programsById],
  );
  const openTrials = useMemo(() => insights?.results.ranking ?? [], [insights]);
  const calendarTrials = useMemo(
    () => (insights?.calendar ?? []).map((c) => ({ nctId: c.nctId, date: c.date })),
    [insights],
  );
  return { ready: input !== null, defaults, scenarios, compare, openTrials, calendarTrials };
}
