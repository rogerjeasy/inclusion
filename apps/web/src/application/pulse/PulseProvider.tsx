// Daily Pulse for the open workspace. Check-ins live in the patient's encrypted
// vault record (PatientState.pulse) and every decision is computed on the device: the free text is
// read ONLY_ON_DEVICE (DeviceModelPort), the temperature by a rule, and red/amber/green by the
// deterministic triage engine over triage-program-1. The model never triages.
import shippedProgram from '@inclusion/conformance/records/triage-program-1.json';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  driftProposals,
  mergeItems,
  newestProgram,
  parseTriageProgram,
  symptomStory,
  triage,
  type CheckIn,
  type DriftProposal,
  type IsoDate,
  type SymptomStory,
  type TriageProgram,
  type TriageResult,
} from '../../domain';
import {
  cleanPulseText,
  pulseTextPrompt,
  pulseTextSchema,
  readTemperature,
  validatePulseText,
  type PulseReading,
  type TemperatureReading,
} from '../../records/pulse/text';
import type { SampleId } from '../../records/samples';
import { localIsoDate, usePatient } from '../patient/PatientProvider';
import type { AgendaContribution } from '../patient/agendaContribution';
import type { DeviceModelPort, NotifierPort } from '../patient/ports';
import { usePreferences } from '../preferences';
import { pulseAgendaItems } from './agenda';
import { reminderDue } from './reminder';
import { samplePulse } from './samples';
import {
  checkInOn,
  cleanPhone,
  DEFAULT_REMINDER_TIME,
  EMPTY_PULSE,
  upsertCheckIn,
  type CheckInDraft,
  type ClinicContact,
  type PulseState,
} from './state';

const SHIPPED = parseTriageProgram(shippedProgram);
if (SHIPPED === null) throw new Error('The shipped triage program is invalid.');
/** The program this build ships with; a newer valid revision from the bundle replaces it. */
export const SHIPPED_TRIAGE_PROGRAM: TriageProgram = SHIPPED;

export interface PulseServices {
  readonly device: DeviceModelPort;
  readonly notifier: NotifierPort;
  now(): Date;
  /** The triage program in the loaded trial bundle (unvalidated), or null. Never throws. */
  triageProgram?(): Promise<unknown>;
}

export interface TextReading extends PulseReading {
  readonly temperature: TemperatureReading | null;
  /** Whether the on-device model read the words (false: only the temperature rule ran). */
  readonly model: boolean;
}

export type ReadTextError = 'EMPTY' | 'NOTHING_FOUND';

export interface PulseContextValue {
  readonly ready: boolean;
  readonly isDemo: boolean;
  readonly today: IsoDate;
  readonly program: TriageProgram;
  readonly checkins: readonly CheckIn[];
  readonly todayCheckIn: CheckIn | undefined;
  /** Today's triage (null until today's check-in is saved). */
  readonly result: TriageResult | null;
  readonly clinic: ClinicContact | undefined;
  readonly reminder: PulseState['reminder'];
  readonly story: SymptomStory;
  readonly drift: readonly DriftProposal[];
  readonly agenda: readonly AgendaContribution[];
  /** Tiring days in a row, when the agenda asks about daily activity (else null). */
  readonly activityDays: number | null;
  readonly modelReady: boolean;
  readonly actions: PulseActions;
}

export interface PulseActions {
  /** Reads the person's own words on the device; nothing is saved until they confirm. */
  readText(text: string): Promise<TextReading | ReadTextError>;
  /** Saves today's check-in and returns the triage it produced. */
  save(draft: CheckInDraft): TriageResult;
  /** False when the number is not a phone number. */
  setClinic(c: { name?: string; afterHours: string; daytime?: string }): boolean;
  setReminder(enabled: boolean, time?: string): void;
  /** Confirms a drift proposal: the fact is updated and trials re-screen on the device. */
  confirmDrift(p: DriftProposal): void;
  dismissDrift(p: DriftProposal): void;
}

const PulseContext = createContext<PulseContextValue | null>(null);

const addDaysIso = (d: IsoDate, n: number): IsoDate => {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

export function PulseProvider({
  services,
  children,
}: {
  services: PulseServices;
  children: ReactNode;
}) {
  const patient = usePatient();
  const { t } = usePreferences();
  const { state, actions: patientActions, ready, isDemo } = patient;
  const pulse = state.pulse ?? EMPTY_PULSE;
  const [clock, setClock] = useState(() => services.now());
  const today = localIsoDate(clock);
  const [bundled, setBundled] = useState<unknown>(null);

  // A newer program from the trial bundle replaces the shipped one, if it is valid.
  useEffect(() => {
    let live = true;
    void services
      .triageProgram?.()
      .then((p) => live && setBundled(p))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [services]);
  const program = useMemo(() => newestProgram(SHIPPED_TRIAGE_PROGRAM, bundled), [bundled]);

  // The clock moves on (the day can change while the app is open; the reminder needs the time).
  useEffect(() => {
    const id = setInterval(() => setClock(services.now()), 60_000);
    return () => clearInterval(id);
  }, [services]);

  // Demo: each synthetic patient brings a few days of synthetic check-ins, once per instance.
  const seededFor = useRef<string | null>(null);
  useEffect(() => {
    const id = state.sampleId as SampleId | undefined;
    if (!ready || !isDemo || !id || pulse.seededFrom === id || seededFor.current === id) return;
    seededFor.current = id;
    const seed = samplePulse(id, today, program);
    patientActions.updatePulse((p) => ({
      ...seed,
      // Anything the person already logged in this demo stays.
      checkins: [
        ...seed.checkins.filter((c) => !(p?.checkins ?? []).some((x) => x.date === c.date)),
        ...(p?.checkins ?? []),
      ].sort((a, b) => a.date.localeCompare(b.date)),
      ...(p?.clinic !== undefined && { clinic: p.clinic }),
      ...(p?.reminder !== undefined && { reminder: p.reminder }),
    }));
  }, [ready, isDemo, state.sampleId, pulse.seededFrom, today, program, patientActions]);

  const todayCheckIn = checkInOn(pulse, today);
  const result = useMemo(
    () => (todayCheckIn ? triage(program, pulse.checkins, today) : null),
    [program, pulse.checkins, today, todayCheckIn],
  );
  const story = useMemo(() => symptomStory(pulse.checkins, today), [pulse.checkins, today]);
  const ecogFact = state.facts.ecog;
  const currentEcog =
    ecogFact?.status === 'CONFIRMED' && typeof ecogFact.value === 'number'
      ? ecogFact.value
      : undefined;
  const drift = useMemo(
    () =>
      driftProposals(pulse.checkins, today, currentEcog).filter(
        (p) =>
          !(pulse.dismissed ?? []).some(
            (d) => d.fact === p.fact && d.value === p.value && d.until >= today,
          ),
      ),
    [pulse.checkins, pulse.dismissed, today, currentEcog],
  );
  const agenda = useMemo(() => pulseAgendaItems(pulse.checkins, today), [pulse.checkins, today]);
  const activity = agenda.find((a) => a.id === 'pulse-activity')?.params.days;

  // The daily reminder: one quiet notification a day while the app is open (no health detail).
  const reminder = pulse.reminder;
  useEffect(() => {
    if (!ready || !reminderDue(reminder, clock, today, todayCheckIn !== undefined)) return;
    services.notifier.show(t('pulse.notify.title'), t('pulse.notify.body'));
    patientActions.updatePulse((p) => {
      const base = p ?? EMPTY_PULSE;
      return base.reminder ? { ...base, reminder: { ...base.reminder, lastShownOn: today } } : base;
    });
  }, [ready, reminder, clock, today, todayCheckIn, services, t, patientActions]);

  const readText = useCallback(
    async (raw: string): Promise<TextReading | ReadTextError> => {
      const text = cleanPulseText(raw);
      if (text === '') return 'EMPTY';
      const temperature = readTemperature(text);
      let reading: PulseReading = { items: [], rejected: 0 };
      let model = false;
      if ((await services.device.availability()) === 'available') {
        try {
          // The device-only port: these words can never reach a cloud model.
          const reply = await services.device.readText(pulseTextPrompt(text), pulseTextSchema());
          reading = validatePulseText(reply, text);
          model = true;
        } catch {
          // Fail closed: nothing read, the tap scale still works.
        }
      }
      if (reading.items.length === 0 && temperature === null) return 'NOTHING_FOUND';
      return { ...reading, temperature, model };
    },
    [services],
  );

  const actions: PulseActions = {
    readText,
    save(draft) {
      const items = draft.items ?? [];
      const base: CheckIn = {
        date: today,
        at: services.now().toISOString(),
        ratings: mergeItems(draft.ratings, items),
        ...(draft.temperatureC !== undefined && { temperatureC: draft.temperatureC }),
        ...(draft.weightKg !== undefined && { weightKg: draft.weightKg }),
        ...(draft.note !== undefined && draft.note.trim() !== '' && { note: draft.note.trim() }),
        ...(items.length > 0 && { items }),
      };
      const others = pulse.checkins.filter((c) => c.date !== today);
      const r = triage(program, [...others, base], today);
      patientActions.updatePulse((p) =>
        upsertCheckIn(p ?? EMPTY_PULSE, {
          ...base,
          triage: { level: r.level, rules: r.fired.map((f) => f.id), revision: r.revision },
        }),
      );
      return r;
    },
    setClinic(c) {
      const afterHours = cleanPhone(c.afterHours);
      const daytime = c.daytime && c.daytime.trim() !== '' ? cleanPhone(c.daytime) : undefined;
      if (afterHours === null || daytime === null) return false;
      const name = c.name?.trim().slice(0, 80);
      patientActions.updatePulse((p) => ({
        ...(p ?? EMPTY_PULSE),
        clinic: {
          afterHours,
          ...(name ? { name } : {}),
          ...(daytime ? { daytime } : {}),
        },
      }));
      return true;
    },
    setReminder(enabled, time) {
      patientActions.updatePulse((p) => {
        const base = p ?? EMPTY_PULSE;
        return {
          ...base,
          reminder: { enabled, time: time ?? base.reminder?.time ?? DEFAULT_REMINDER_TIME },
        };
      });
    },
    confirmDrift(p) {
      patientActions.answerInterview('ecog', { value: p.value, observedAt: today });
    },
    dismissDrift(p) {
      patientActions.updatePulse((s) => {
        const base = s ?? EMPTY_PULSE;
        return {
          ...base,
          dismissed: [
            ...(base.dismissed ?? []).filter((d) => d.until >= today),
            { fact: p.fact, value: p.value, until: addDaysIso(today, 7) },
          ],
        };
      });
    },
  };

  const value: PulseContextValue = {
    ready,
    isDemo,
    today,
    program,
    checkins: pulse.checkins,
    todayCheckIn,
    result,
    clinic: pulse.clinic,
    reminder,
    story,
    drift,
    agenda,
    activityDays: typeof activity === 'number' ? activity : null,
    modelReady: patient.device.availability === 'available',
    actions,
  };
  return <PulseContext.Provider value={value}>{children}</PulseContext.Provider>;
}

export function usePulse(): PulseContextValue {
  const v = useContext(PulseContext);
  if (!v) throw new Error('usePulse must be used inside <PulseProvider>.');
  return v;
}
