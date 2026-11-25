// Visit Loop: walk in with the right questions, walk out with the doors
// updated. Its state lives in the patient's encrypted vault (PatientState.visitLoop, saved by
// PatientProvider); this provider adds the device-only reading of the After-Visit Summary, the
// morning-of reminder, the ranked agenda and the proactive Door Check. No decision here is a
// model's: the agenda, the class mapping and the Door Check are deterministic.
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
import { dependencyIndex, type Group, type IsoDate } from '../../domain';
import {
  avsPrompt,
  avsSchema,
  answerableFacts,
  EMPTY_READING,
  isReadingEmpty,
  mergeReadings,
  readAvsRules,
  validateAvs,
  type AvsDoc,
  type AvsReading,
} from '../../records/afterVisit';
import { sampleAfterVisit, SAMPLE_VISIT } from '../../records/afterVisitSamples';
import { publicDrugPrompt } from '../../records/drugExplainer';
import type { Candidate } from '../../records/facts';
import { useSettings } from '../config';
import { usePreferences, useT } from '../preferences';
import type { TestExplainerPort } from '../results/ports';
import { polishPrompt, polishSchema, validatePolish, type AgendaLine } from './agendaPolish';
import { AGENDA_CONTRIBUTORS } from './agendaContributors';
import type { AgendaContribution, AgendaContributor } from './agendaContribution';
import { careTeamQuestions, type BriefExtras } from './brief';
import { localIsoDate, MAX_PHOTO_BYTES, usePatient } from './PatientProvider';
import type { DeviceModelPort, InferenceSource, NotifierPort, TextLocatorPort } from './ports';
import type { SharedBrief } from './state';
import {
  activeAlerts,
  addVisit,
  buildAgenda,
  deleteVisit,
  dismissAlert,
  doorAlert,
  dueVisitReminders,
  editVisit,
  EMPTY_VISIT_LOOP,
  groupsOf,
  markVisitsNotified,
  nextVisit,
  proactiveDoorChecks,
  rescreenSummary,
  upcomingVisits,
  withAlerts,
  type AfterVisitRecord,
  type DoorAlert,
  type PlannedMedication,
  type RescreenSummary,
  type Visit,
  type VisitError,
  type VisitInput,
  type VisitLoopState,
} from './visitLoop';

export interface VisitLoopServices {
  readonly device: DeviceModelPort;
  readonly textLocator: TextLocatorPort;
  readonly notifier: NotifierPort;
  now(): Date;
  /** Uniform in [0, 1), for visit IDs. */
  random(): number;
}

export type SummaryInput =
  | { readonly kind: 'text'; readonly text: string; readonly visitId?: string }
  | { readonly kind: 'photo'; readonly image: Blob; readonly visitId?: string };

/** Why a summary could not be read: each says what to do next. */
export type SummaryError =
  | 'DEMO_ONLY'
  | 'DISABLED'
  | 'EMPTY'
  | 'NOT_AN_IMAGE'
  | 'TOO_LARGE'
  | 'MODEL_UNAVAILABLE'
  | 'NOTHING_FOUND';

export interface SummaryReading {
  readonly reading: AvsReading;
  readonly method: 'PHOTO' | 'TEXT';
  readonly visitId?: string;
  /** The model added items the rules did not find. */
  readonly fromModel: number;
  /** A photo whose quotes could not be checked (no text detector on this device). */
  readonly unchecked: boolean;
}

/** What the patient confirmed, item by item. */
export interface SummaryChoice {
  readonly answers: readonly Candidate[];
  readonly medications: readonly PlannedMedication[];
  readonly procedures: readonly { readonly kind: string; readonly quote: string }[];
  readonly nextVisit?: IsoDate;
}

export interface SaveOutcome extends RescreenSummary {
  readonly facts: number;
  /** Planned or new medicines noted (not added to the treatment history). */
  readonly medications: number;
  readonly alerts: readonly DoorAlert[];
}

/**
 * "What is capecitabine?": public medicine, so the question may go to the cloud model
 * (PREFER_IN_CLOUD); only the drug's public name from the RxNorm table is ever asked. GLOSSARY when
 * no model answered: the built-in entry for the drug's class (visitLoop.drugGlossary.<class>).
 */
export type DrugExplainOutcome =
  | { readonly kind: 'MODEL'; readonly source: InferenceSource; readonly text: string }
  | { readonly kind: 'GLOSSARY'; readonly therapyClass: string | null };

/** The agenda's wording, polished on the device: accepted rewrites by line ID. */
export type PolishOutcome = Readonly<Record<string, string>> | 'UNAVAILABLE';

export interface VisitLoopValue {
  readonly loop: VisitLoopState;
  readonly upcoming: readonly Visit[];
  readonly next: Visit | null;
  readonly agenda: readonly AgendaContribution[];
  readonly alerts: readonly DoorAlert[];
  /** Facts the agenda asks about (the model may answer only these and the report facts). */
  readonly openFacts: readonly string[];
  /** The result of the last save, once the re-screening ran. */
  readonly lastSave: SaveOutcome | null;
  /** The demo patient's synthetic After-Visit Summary, if this is a demo with one. */
  readonly sample: { readonly title: string; readonly text: string } | null;
  readonly actions: {
    addVisit(input: VisitInput): VisitError | null;
    editVisit(id: string, input: VisitInput): VisitError | null;
    deleteVisit(id: string): void;
    /** Demo: a synthetic visit today, so the whole loop can be played. */
    addSampleVisit(): void;
    readSummary(input: SummaryInput): Promise<SummaryReading | SummaryError>;
    saveSummary(reading: SummaryReading, choice: SummaryChoice): void;
    dismissAlert(therapyClass: string): void;
    clearLastSave(): void;
    /** Shares the brief with this agenda through the encrypted Round-Trip link. */
    shareAgenda(visit: Visit | null): Promise<SharedBrief>;
    briefExtras(visit: Visit | null): BriefExtras;
    /** The public drug explainer (public name only; never the patient's dose, dates or notes). */
    explainDrug(drug: string): Promise<DrugExplainOutcome>;
    /**
     * Optional polishing of the agenda's wording, ON THE DEVICE only. Lines whose rewrite fails the
     * validator keep their original wording (absent from the result).
     */
    polishAgenda(lines: readonly AgendaLine[]): Promise<PolishOutcome>;
  };
}

const VisitLoopContext = createContext<VisitLoopValue | null>(null);

const newId = (random: () => number): string =>
  `v${Array.from({ length: 10 }, () => Math.floor(random() * 36).toString(36)).join('')}`;

interface PendingSave {
  readonly before: Readonly<Record<string, Group>>;
  readonly meds: readonly PlannedMedication[];
  readonly facts: number;
  /** The fact IDs saved: a trial is re-screened when its rules read one of them (MAT-11). */
  readonly saved: readonly string[];
  readonly startOn?: IsoDate;
}

/** No explainer model: the built-in glossary answers. */
const NO_EXPLAINER: TestExplainerPort = { explain: async () => null };

export function VisitLoopProvider({
  services,
  explainer = NO_EXPLAINER,
  contributors = AGENDA_CONTRIBUTORS,
  children,
}: {
  services: VisitLoopServices;
  /** The public explainer (the same PREFER_IN_CLOUD instance as Results Before the Call's). */
  explainer?: TestExplainerPort;
  /**
   * INTEGRATION POINT: other features' agenda items (Daily Pulse symptoms, Results flagged for
   * questions). Defaults to the registry in agendaContributors.ts; tests inject their own.
   */
  contributors?: readonly AgendaContributor[];
  children: ReactNode;
}) {
  const patient = usePatient();
  const { state, insights, isDemo, ready, actions: pa } = patient;
  const t = useT();
  const { language } = usePreferences();
  const settings = useSettings();
  const today = localIsoDate(services.now());
  const loop = state.visitLoop ?? EMPTY_VISIT_LOOP;
  const [lastSave, setLastSave] = useState<SaveOutcome | null>(null);
  const [pending, setPending] = useState<PendingSave | null>(null);
  const nowIso = () => services.now().toISOString();

  // ---- the agenda: deterministic, re-ranked on every change ----
  const extra = useMemo(() => {
    const out: AgendaContribution[] = [];
    for (const c of contributors) {
      try {
        out.push(...c({ state, insights, today }));
      } catch {
        // One feature's mistake never takes the agenda down.
      }
    }
    return out;
  }, [contributors, state, insights, today]);
  const questions = useMemo(() => {
    if (!insights) return [];
    const known = new Set(
      Object.values(state.facts)
        .filter((f) => f.status === 'CONFIRMED')
        .map((f) => f.id),
    );
    return careTeamQuestions(insights.results, insights.impacts, known, 20);
  }, [insights, state.facts]);
  const openFacts = useMemo(() => questions.map((q) => q.fact), [questions]);
  const openQuestions = useMemo(
    () =>
      questions.flatMap((q) =>
        q.settles === 0 && q.openIn !== undefined ? [{ fact: q.fact, openIn: q.openIn }] : [],
      ),
    [questions],
  );
  const agenda = useMemo(
    () =>
      buildAgenda(
        {
          impacts: insights?.impacts ?? [],
          calendar: insights?.calendar ?? [],
          nearMisses: insights?.nearMisses ?? [],
          alerts: loop.alerts,
          today,
          openQuestions,
        },
        extra,
      ),
    [insights, loop.alerts, today, extra, openQuestions],
  );

  // ---- the morning-of reminder: one quiet notification, no medical detail (PRV-11) ----
  const dueCount = dueVisitReminders(loop, today, services.now().getHours()).length;
  useEffect(() => {
    if (!ready || dueCount === 0) return;
    const due = dueVisitReminders(loop, today, services.now().getHours());
    services.notifier.show(t('visitLoop.notifyTitle'), t('visitLoop.notifyBody'));
    pa.updateVisitLoop((v) =>
      markVisitsNotified(
        v,
        due.map((d) => d.id),
        nowIso(),
      ),
    );
    // `pa` is rebuilt on every render; readiness and the count are what matter.
  }, [ready, dueCount, today]);

  // ---- after a save: the re-screening summary and the proactive Door Check ----
  const doorCheckRef = useRef(pa.doorCheck);
  doorCheckRef.current = pa.doorCheck;
  useEffect(() => {
    if (!pending || (pending.facts > 0 && !insights)) return;
    const results = insights?.results ?? null;
    const distances = new Map((results?.trials ?? []).map((t) => [t.nctId, t.distanceKm]));
    const alerts: DoorAlert[] = [];
    for (const c of proactiveDoorChecks(
      pending.meds.map((m) => ({ text: m.drug, status: m.status })),
      activeAlerts(loop, today).map((a) => a.therapyClass),
    )) {
      const summary = doorCheckRef.current({ kind: 'class', therapyClass: c.therapyClass }, true);
      if (!summary) continue;
      pa.rememberDoorCheck({ ...summary, label: c.drug });
      const med = pending.meds.find((m) => m.therapyClass === c.therapyClass);
      const a = doorAlert(
        summary,
        c.drug,
        distances,
        today,
        nowIso(),
        med?.startOn ?? pending.startOn,
      );
      if (a) alerts.push(a);
    }
    if (alerts.length > 0) pa.updateVisitLoop((v) => withAlerts(v, alerts));
    const rs = results
      ? rescreenSummary(
          pending.before,
          results,
          patient.programs.filter((p) => pending.saved.some((f) => dependencyIndex(p).has(f)))
            .length,
        )
      : { rescreened: 0, nowPossible: 0 };
    setLastSave({ ...rs, facts: pending.facts, medications: pending.meds.length, alerts });
    setPending(null);
  }, [pending, insights]);

  const readSummary = useCallback(
    async (input: SummaryInput): Promise<SummaryReading | SummaryError> => {
      const sample = sampleAfterVisit(state.sampleId);
      const visit =
        input.visitId !== undefined ? loop.visits.find((v) => v.id === input.visitId) : undefined;
      const date = visit && visit.date <= today ? visit.date : today;
      const title = t('visitLoop.summaryTitle');
      const visitId = input.visitId !== undefined ? { visitId: input.visitId } : {};
      if (input.kind === 'text') {
        const text = input.text.trim();
        if (text === '') return 'EMPTY';
        // The demo reads only its own synthetic summary: no real person's words enter a demo.
        if (isDemo && (!sample || text !== sample.text.trim())) return 'DEMO_ONLY';
        const doc: AvsDoc = { text, document: 'CLINICAL_NOTE', title, date };
        const rules = readAvsRules({ ...doc, text }, openFacts);
        let model: AvsReading = EMPTY_READING;
        if (
          settings.features.lens_model &&
          (await services.device.availability()) === 'available'
        ) {
          try {
            // Device-only port: the summary never reaches the cloud, whatever the Privacy Dial says.
            const reply = await services.device.readText(
              avsPrompt(openFacts, text),
              avsSchema(answerableFacts(openFacts)),
            );
            model = validateAvs(reply, doc, openFacts);
          } catch {
            // The rules' reading stands.
          }
        }
        const reading = mergeReadings(rules, model);
        if (isReadingEmpty(reading)) return 'NOTHING_FOUND';
        return {
          reading,
          method: 'TEXT',
          fromModel: count(reading) - count(rules),
          unchecked: false,
          ...visitId,
        };
      }
      if (isDemo) return 'DEMO_ONLY';
      if (!settings.features.report_snap) return 'DISABLED';
      if (!/^image\/(?:jpeg|png)$/.test(input.image.type)) return 'NOT_AN_IMAGE';
      if (input.image.size > MAX_PHOTO_BYTES) return 'TOO_LARGE';
      if ((await services.device.availability()) !== 'available') return 'MODEL_UNAVAILABLE';
      // The device's own text detector, when it has one: the rules read its words, and every quote
      // the model gives is checked against them.
      const words = await services.textLocator.read(input.image).catch(() => null);
      const ocr = words ? words.words.map((w) => w.text).join(' ') : null;
      const doc: AvsDoc = { text: ocr, document: 'REPORT_PHOTO', title, date };
      const rules = ocr ? readAvsRules({ ...doc, text: ocr }, openFacts) : EMPTY_READING;
      let model: AvsReading = EMPTY_READING;
      try {
        const reply = await services.device.readImage(
          avsPrompt(openFacts, null),
          input.image,
          avsSchema(answerableFacts(openFacts)),
        );
        model = validateAvs(reply, doc, openFacts);
      } catch {
        // Fall through to the rules' reading (if the detector found words).
      }
      const reading = mergeReadings(rules, model);
      if (isReadingEmpty(reading)) return 'NOTHING_FOUND';
      return {
        reading,
        method: 'PHOTO',
        fromModel: count(reading) - count(rules),
        unchecked: ocr === null,
        ...visitId,
      };
    },
    [state.sampleId, loop.visits, today, isDemo, openFacts, settings, services, t],
  );

  const value: VisitLoopValue = {
    loop,
    upcoming: upcomingVisits(loop, today),
    next: nextVisit(loop, today),
    agenda,
    alerts: activeAlerts(loop, today),
    openFacts,
    lastSave,
    sample: isDemo ? sampleAfterVisit(state.sampleId) : null,
    actions: {
      addVisit(input) {
        const id = newId(services.random);
        const at = nowIso();
        const next = addVisit(loop, input, id, at);
        if (typeof next === 'string') return next;
        pa.updateVisitLoop((v) => {
          const r = addVisit(v, input, id, at);
          return typeof r === 'string' ? v : r;
        });
        return null;
      },
      editVisit(id, input) {
        const next = editVisit(loop, id, input);
        if (typeof next === 'string') return next;
        pa.updateVisitLoop((v) => {
          const r = editVisit(v, id, input);
          return typeof r === 'string' ? v : r;
        });
        return null;
      },
      deleteVisit: (id) => pa.updateVisitLoop((v) => deleteVisit(v, id)),
      addSampleVisit() {
        if (!isDemo) return;
        const id = newId(services.random);
        pa.updateVisitLoop((v) => {
          const r = addVisit(v, { ...SAMPLE_VISIT, date: today }, id, nowIso());
          return typeof r === 'string' ? v : r;
        });
      },
      readSummary,
      saveSummary(reading, choice) {
        const before = groupsOf(insights?.results);
        pa.saveConfirmedFacts(
          choice.answers,
          reading.method === 'PHOTO' ? 'PHOTO' : 'NOTE',
          t('visitLoop.summaryTitle'),
        );
        const record: AfterVisitRecord = {
          id: newId(services.random),
          at: nowIso(),
          method: reading.method,
          facts: choice.answers.length,
          medications: choice.medications,
          procedures: choice.procedures,
          ...(reading.visitId !== undefined && { visitId: reading.visitId }),
          ...(choice.nextVisit !== undefined && { nextVisit: choice.nextVisit }),
        };
        const id = newId(services.random);
        const from = loop.visits.find((v) => v.id === reading.visitId);
        pa.updateVisitLoop((v) => {
          let s: VisitLoopState = { ...v, afterVisits: [record, ...v.afterVisits].slice(0, 20) };
          if (
            choice.nextVisit !== undefined &&
            !v.visits.some((x) => x.date === choice.nextVisit)
          ) {
            const r = addVisit(
              s,
              {
                date: choice.nextVisit,
                clinician: from?.clinician ?? '',
                place: from?.place ?? '',
              },
              id,
              nowIso(),
            );
            if (typeof r !== 'string') s = r;
          }
          return s;
        });
        setLastSave(null);
        setPending({
          before,
          meds: choice.medications,
          facts: choice.answers.length,
          saved: choice.answers.map((a) => a.id),
        });
      },
      dismissAlert: (therapyClass) =>
        pa.updateVisitLoop((v) => dismissAlert(v, therapyClass, nowIso())),
      clearLastSave: () => setLastSave(null),
      briefExtras: (visit) => ({ agenda, ...(visit && { visitDate: visit.date }) }),
      shareAgenda: (visit) => pa.shareBrief({ agenda, ...(visit && { visitDate: visit.date }) }),
      async explainDrug(drug) {
        const prompt = publicDrugPrompt(drug, language);
        if (!prompt) return { kind: 'GLOSSARY', therapyClass: null };
        const still = pa.workspaceGuard();
        // A demo never spends on a cloud model (on-device, then the glossary).
        const r = await explainer.explain(prompt, { allowCloud: !isDemo }).catch(() => null);
        // Public text only, and nothing is written; still, an answer is not shown in another workspace.
        if (!still() || !r) return { kind: 'GLOSSARY', therapyClass: prompt.therapyClass };
        return { kind: 'MODEL', source: r.source, text: r.text };
      },
      async polishAgenda(lines) {
        const prompt = polishPrompt(lines, language);
        if (!prompt) return {};
        if ((await services.device.availability().catch(() => 'unsupported')) !== 'available')
          return 'UNAVAILABLE';
        const still = pa.workspaceGuard();
        try {
          // readText is the device-only port: the agenda's lines never go to the cloud.
          const reply = await services.device.readText(prompt, polishSchema());
          if (!still()) return {};
          return validatePolish(lines, JSON.parse(reply) as unknown);
        } catch {
          return {};
        }
      },
    },
  };
  return <VisitLoopContext.Provider value={value}>{children}</VisitLoopContext.Provider>;
}

const count = (r: AvsReading): number =>
  r.answers.length + r.medications.length + r.procedures.length + (r.nextVisit ? 1 : 0);

export function useVisitLoop(): VisitLoopValue {
  const v = useContext(VisitLoopContext);
  if (!v) throw new Error('useVisitLoop must be used inside <VisitLoopProvider>.');
  return v;
}
