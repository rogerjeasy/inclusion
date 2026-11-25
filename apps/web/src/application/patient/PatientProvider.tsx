// The patient's private workspace: facts, travel, privacy mode, screening and results. Everything is
// kept in the encrypted Vault of the current user (one vault per account or demo instance) and
// computed on the device. The UI reads it through usePatient() and never touches storage, models
// or the network.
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
  eligibilityCalendar,
  nearMisses,
  oneFactAway,
  screen,
  screenIncremental,
  summarize,
  type CalendarEntry,
  type CriteriaProgram,
  type DeidentifiedSummary,
  type FactImpact,
  type FactInput,
  type Group,
  type LocationProfile,
  type NearMiss,
  type ScreenCache,
  type ScreenInput,
  type ScreeningResults,
} from '../../domain';
import {
  confirmAll,
  confirmFact,
  countFacts,
  engineFacts,
  forge,
  removeFact,
  resolveConflict,
  setFact,
  type Candidate,
  type FactCounts,
  type FactSource,
  type FactStore,
} from '../../records/facts';
import type { ResultsVault } from '../results/state';
import { FhirInputError, mapFhir, parseFhirText } from '../../records/fhir';
import { packAvailable, packVerdicts, parseDemoPack } from './demoPack';
import { timelineCandidates, type Timeline } from '../../records/lines';
import {
  lensPrompt,
  lensSchema,
  newOnly,
  photoPrompt,
  validateLens,
} from '../../records/notes/lens';
import { readNote } from '../../records/notes/patterns';
import { locateQuote, type Box } from '../../records/notes/locate';
import {
  interviewPrompt,
  interviewSchema,
  MAX_ANSWER_CHARS,
  validateInterview,
  type InterviewReading,
} from '../../records/interview';
import { samplePatient, type SampleId } from '../../records/samples';
import { normalizeZip } from '../../records/geo';
import { useSettings } from '../config';
import { isActive, useSession } from '../session';
import { useTrialPrograms, useTrials } from '../trials';
import {
  buildBrief,
  parseReply,
  withAgenda,
  type Brief,
  type BriefExtras,
  type CareTeamAnswer,
  type CareTeamReply,
} from './brief';
import { EMPTY_VISIT_LOOP, type VisitLoopState } from './visitLoop';
import { runDoorCheck, type DoorCheckQuery, type DoorCheckSummary } from './doorCheck';
import {
  narrativePrompt,
  narrativeSchema,
  parseScenarios,
  saveScenario,
  validateNarrative,
  type ComparisonTable,
  type CrossroadsScenario,
  type KeepDoorsOpenBrief,
  type NarrativeSentence,
} from '../crossroads/core';
import type { Language } from '../i18n';
import { pressureDue, pressureReport } from './pressure';
import {
  addProfile as addToProfiles,
  EMPTY_PROFILES,
  newProfileId,
  parseProfiles,
  profileOwner,
  PROFILES_KEY,
  removeProfile as removeFromProfiles,
  renameProfile as renameInProfiles,
  switchProfile as switchInProfiles,
  type ProfilesIndex,
} from './profiles';
import { cleanQuestion, qaPrompt, qaSchema, qaSources, validateQa, type QaResult } from './trialQa';
import { dueReminders, markNotified, toggleReminder as toggleInList } from './reminders';
import { airplaneProof, type AirplaneOutcome } from './airplane';
import {
  batchImpact,
  batchRouting,
  countedAvailability,
  countsDue,
  COUNTS_BUFFER_MAX,
  judgeOutcome,
} from './telemetry';
import type {
  BriefRelayPort,
  ConnectivityPort,
  CountedFallback,
  CountsPort,
  DeviceModelPort,
  ImpactEvent,
  LockCredential,
  LockPort,
  LockSupport,
  NotificationState,
  TextLocatorPort,
  NotifierPort,
  RoutingEvent,
  JudgePort,
  JudgeRouter,
  LedgerEntry,
  LedgerPort,
  ModelAvailability,
  PortalPort,
  PressurePort,
  PrivacyMode,
  ReportsPort,
  ProblemReport,
  VaultPort,
  VerdictSource,
  ZipLookupPort,
} from './ports';
import { runScreening, type ScreeningEvent, type ScreeningStats } from './screening';
import {
  EMPTY_PATIENT,
  PATIENT_KEY,
  parsePatient,
  shouldAutoWipe,
  toggleSaved,
  watchChanges,
  type PatientState,
  type SharedBrief,
  type SourceKind,
  type SourceRecord,
  type TravelProfile,
} from './state';

export interface PatientServices {
  openVault(owner: string): VaultPort;
  /** The public demo pack for a bundle version (unvalidated JSON), or null. Never throws. */
  demoPack(bundleVersion: number): Promise<unknown>;
  ledger: LedgerPort & { bind(vault: VaultPort | null): Promise<void> };
  judge: JudgePort;
  device: DeviceModelPort;
  relay: BriefRelayPort;
  portal: PortalPort;
  reports: ReportsPort;
  /** Criteria Pressure Map (ECO-02). */
  pressure: PressurePort;
  /** Content-free routing telemetry and impact counters (PRV-13, ECO-04). */
  counts: CountsPort;
  /** Airplane Challenge (PRV-04). */
  connectivity: ConnectivityPort;
  /** Eligibility Calendar reminders as browser notifications (MAT-07). */
  notifier: NotifierPort;
  /** App lock with the device's fingerprint, face or PIN (PRV-09). */
  lock: LockPort;
  /** Report Snap: where the quoted words are on the photo, found on the device (REC-08). */
  textLocator: TextLocatorPort;
  /** Uniform in [0, 1), from a cryptographic source (randomized response). */
  random(): number;
  zip(): Promise<ZipLookupPort>;
  now(): Date;
}

export type ImportError = 'NOT_JSON' | 'NOT_FHIR' | 'EMPTY' | 'DEMO_ONLY' | 'NOTHING_FOUND';

/** Why Report Snap could not read a photo (REC-08): each says what to do next. */
export type SnapError =
  | 'DEMO_ONLY'
  | 'DISABLED'
  | 'NOT_AN_IMAGE'
  | 'TOO_LARGE'
  | 'MODEL_UNAVAILABLE'
  | 'UNREADABLE'
  | 'NOTHING_FOUND';

export interface SnapHighlight {
  readonly fact: string;
  readonly value: Candidate['value'];
  readonly quote: string;
  /** Where the quote is on the photo (image pixels), or null when it could not be placed. */
  readonly boxes: readonly Box[] | null;
}

export interface SnapResult {
  readonly facts: number;
  readonly highlights: readonly SnapHighlight[];
  /** The photo's size as the text detector saw it (for the highlight overlay), if it ran. */
  readonly size: { readonly width: number; readonly height: number } | null;
}

/** Larger photos are refused rather than slowing the on-device model to a crawl. */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
export type TravelError = 'ZIP_INVALID' | 'ZIP_UNKNOWN';

export interface ImportSummary {
  readonly facts: number;
  readonly notes: number;
  readonly fromModel: number;
}

export interface ScreeningRun {
  readonly running: boolean;
  readonly event: ScreeningEvent | null;
  readonly stats: ScreeningStats | null;
}

export interface PatientInsights {
  readonly results: ScreeningResults;
  /** MAT-11: how many trials the last change re-checked (all of them on a full screening). */
  readonly rechecked: { readonly count: number; readonly total: number; readonly full: boolean };
  readonly impacts: readonly FactImpact[];
  readonly calendar: readonly CalendarEntry[];
  readonly nearMisses: readonly NearMiss[];
}

export interface PatientContextValue {
  readonly ready: boolean;
  readonly isDemo: boolean;
  readonly state: PatientState;
  readonly counts: FactCounts;
  readonly now: string;
  readonly programs: readonly CriteriaProgram[];
  readonly programsById: ReadonlyMap<string, CriteriaProgram>;
  readonly insights: PatientInsights | null;
  readonly summary: DeidentifiedSummary;
  readonly screening: ScreeningRun;
  readonly device: {
    readonly availability: ModelAvailability | null;
    readonly progress: number | null;
  };
  readonly ledger: readonly LedgerEntry[];
  readonly answers: readonly { readonly share: SharedBrief; readonly reply: CareTeamReply }[];
  /** Caregiver profiles on this device (REC-14). */
  readonly profiles: ProfilesIndex;
  /** The effective count settings (PRV-13 default from Remote Config; ECO-04 never in a demo). */
  readonly counting: { readonly telemetry: boolean; readonly impact: boolean };
  /** Whether this browser may show reminder notifications (MAT-07). */
  readonly notifications: NotificationState;
  /** App lock (PRV-09): whether it is on, and whether the workspace is locked right now. */
  readonly lock: { readonly enabled: boolean; readonly locked: boolean };
  readonly actions: PatientActions;
}

export interface PatientActions {
  loadSample(id: SampleId): Promise<ImportSummary>;
  importFhir(
    text: string,
    label: string,
    kind?: Extract<SourceKind, 'FILE' | 'PORTAL'>,
  ): Promise<ImportSummary | ImportError>;
  readReport(text: string, title: string): Promise<ImportSummary | ImportError>;
  /** Report Snap (REC-08): reads a photo on the device and places each quote on it. */
  snapReport(image: Blob, title: string): Promise<SnapResult | SnapError>;
  confirm(id: string): void;
  confirmAll(): void;
  setFact(id: string, input: FactInput): void;
  remove(id: string): void;
  resolve(id: string, choice: Candidate): void;
  applyTimeline(t: Timeline): void;
  setTravel(zip: string, radiusKm: number): Promise<TravelError | null>;
  clearTravel(): void;
  setPrivacy(mode: PrivacyMode): void;
  runScreening(): Promise<void>;
  cancelScreening(): void;
  doorCheck(q: DoorCheckQuery, newLine?: boolean): DoorCheckSummary | null;
  rememberDoorCheck(s: DoorCheckSummary): void;
  readonly doorChecks: readonly DoorCheckSummary[];
  toggleSaved(nctId: string): void;
  setTrialNote(nctId: string, note: string): void;
  downloadModel(): Promise<void>;
  refreshModel(): Promise<void>;
  /** Visit Loop adds its agenda and the visit date to the brief (and to the shared link). */
  buildBrief(extra?: BriefExtras): Brief | null;
  shareBrief(extra?: BriefExtras): Promise<SharedBrief>;
  /** Visit Loop: changes its part of the vault state (visits, summaries, alerts). */
  updateVisitLoop(f: (v: VisitLoopState) => VisitLoopState): void;
  /** Saves values the patient confirmed one by one (After-Visit Summary): forged and confirmed. */
  saveConfirmedFacts(cands: readonly Candidate[], kind: SourceKind, label: string): void;
  checkAnswers(): Promise<number>;
  applyAnswer(share: SharedBrief, answer: CareTeamAnswer): void;
  markReviewed(share: SharedBrief): void;
  setAutoWipe(days: number | null): void;
  markAirplaneOffered(): void;
  dismissChanges(): void;
  wipe(): Promise<void>;
  connectPortal(returnPath: string): Promise<void>;
  portalReturning(): boolean;
  completePortal(): Promise<ImportSummary | ImportError>;
  sendReport(r: ProblemReport): Promise<void>;
  /** Guided Fact Interview (REC-12): saves one confirmed answer. */
  answerInterview(id: string, input: FactInput, quote?: string): void;
  /** Reads a free-text answer on the device; nothing is saved until the person confirms. */
  readInterviewAnswer(
    id: string,
    text: string,
  ): Promise<InterviewReading | 'UNAVAILABLE' | 'NOT_FOUND'>;
  /** Caregiver profiles (REC-14). Adding one opens it. Returns false when it can't be added. */
  addProfile(label: string): Promise<boolean>;
  /** null opens the account holder's own workspace. */
  switchProfile(id: string | null): Promise<void>;
  renameProfile(id: string, label: string): Promise<void>;
  /** Erases that profile's vault, then removes it from the list. */
  removeProfile(id: string): Promise<void>;
  /** Criteria Pressure Map opt-in (ECO-02). */
  setPressureOptIn(on: boolean): void;
  /** Trial Q&A (TRI-10), on the device only. */
  askTrial(nctId: string, question: string): Promise<QaResult | 'UNAVAILABLE' | 'EMPTY'>;
  /** PRV-13 toggle. */
  setTelemetryOptIn(on: boolean): void;
  /** ECO-04 toggle (opt-in). */
  setImpactOptIn(on: boolean): void;
  /** Counts one tap or share toward the public totals, when the person opted in (ECO-04). */
  recordImpact(event: ImpactEvent): void;
  /** Eligibility Calendar reminder for a trial, on its earliest date (MAT-07): on or off. */
  toggleReminder(nctId: string, date: string): void;
  /** Removes a reminder (after its day, or when no longer wanted). */
  dismissReminder(nctId: string): void;
  /**
   * Airplane Challenge (PRV-04): checks that the device is really offline, runs the screening,
   * and returns what the ledger recorded meanwhile.
   */
  airplaneChallenge(): Promise<AirplaneOutcome>;
  /** Whether the browser says it is online, and a subscription to changes. */
  online(): boolean;
  onConnectivityChange(listener: () => void): () => void;
  /** PRV-09: whether this device has a fingerprint, face or PIN the app can use. */
  lockSupport(): Promise<LockSupport>;
  /** Turns the lock on (creates a passkey for this workspace). False if cancelled. */
  enableLock(label: string): Promise<boolean>;
  /** Turns it off, after one more check that it is really the owner. */
  disableLock(): Promise<boolean>;
  /** Unlocks with the fingerprint, face or PIN. */
  unlock(): Promise<boolean>;
  lockNow(): void;
  /** Asks the browser for notifications (after a tap). */
  requestNotifications(): Promise<NotificationState>;
  /**
   * Marks the reminders due today as notified and, when allowed, shows one browser notification
   * with this quiet text. Returns how many were due.
   */
  notifyDueReminders(title: string, body: string): number;
  /** Crossroads: saves a scenario (its paths, not its results) in the encrypted vault. */
  saveCrossroads(s: CrossroadsScenario): void;
  removeCrossroads(id: string): void;
  /** Crossroads: the table that goes into the brief as the Keep-doors-open section, or none. */
  setCrossroadsBrief(b: KeepDoorsOpenBrief | null): void;
  /**
   * Crossroads narrative on the device only (ONLY_ON_DEVICE): validated sentences, [] when none
   * survived, or UNAVAILABLE without a device model (the screen then shows the template).
   */
  narrateCrossroads(
    table: ComparisonTable,
    language: Language,
  ): Promise<readonly NarrativeSentence[] | 'UNAVAILABLE'>;
  /**
   * Results Before the Call: one atomic change to the results inbox and, when the patient adds a
   * delivery's values, to their facts (and the list of sources).
   */
  /**
   * A check that the workspace open now is still the one open when it was taken (another profile,
   * user, demo or a wipe makes it false). Async work captures it before its first await and drops
   * its result when it turns false, so nothing lands in someone else's vault.
   */
  workspaceGuard(): () => boolean;
  /**
   * An opaque tag for the workspace open now (account or demo instance, and profile). A portal
   * sign-in that leaves the page carries it, so it can finish only where it started.
   */
  workspaceTag(): string;
  updateResults(
    f: (
      results: ResultsVault | undefined,
      facts: FactStore,
    ) => { results: ResultsVault; facts?: FactStore; source?: SourceRecord },
  ): void;
  /** Daily Pulse (application/pulse): changes its part of the encrypted workspace. */
  updatePulse(f: (pulse: PatientState['pulse']) => NonNullable<PatientState['pulse']>): void;
  /** Hearth (PRV-14): routes judge calls down the privacy ladder; null restores the default. */
  setJudgeRouter(router: JudgeRouter | null): void;
}

const PatientContext = createContext<PatientContextValue | null>(null);

/** The device's local calendar date (the engine's `now`). */
export function localIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const BRIEF_TTL_DAYS = 7;

/** The app lock's passkey, kept in the account's own vault (PRV-09). */
const LOCK_KEY = 'lock';
/** Back in view after this long in the background: locked again. */
export const LOCK_AFTER_MS = 5 * 60_000;

function parseLock(raw: unknown): LockCredential | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const c = raw as Partial<LockCredential>;
  return typeof c.credentialId === 'string' &&
    typeof c.publicKey === 'string' &&
    (c.alg === -7 || c.alg === -257) &&
    typeof c.createdAt === 'string'
    ? { credentialId: c.credentialId, publicKey: c.publicKey, alg: c.alg, createdAt: c.createdAt }
    : null;
}

/** Whether a model reply parses as JSON (a content-free "malformed" check for the counts). */
const isJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

export function PatientProvider({
  services,
  children,
}: {
  services: PatientServices;
  children: ReactNode;
}) {
  const session = useSession();
  const trials = useTrials();
  // Remote Config (OPS-05): sizes and kill switches, re-read on every render.
  const settings = useSettings();
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const demoRef = useRef(session.status === 'demo');
  demoRef.current = session.status === 'demo';
  const owner = isActive(session) ? session.uid : null;
  const isDemo = session.status === 'demo';

  const [vault, setVault] = useState<VaultPort | null>(null);
  // The account's own vault: the privacy ledger, the profile list and the account holder's facts.
  const [mainVault, setMainVault] = useState<VaultPort | null>(null);
  const [profiles, setProfiles] = useState<ProfilesIndex | null>(null);
  const [state, setState] = useState<PatientState>(EMPTY_PATIENT);
  const [ready, setReady] = useState(false);
  const [screening, setScreening] = useState<ScreeningRun>({
    running: false,
    event: null,
    stats: null,
  });
  const [availability, setAvailability] = useState<ModelAvailability | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [ledger, setLedger] = useState<readonly LedgerEntry[]>([]);
  const [answers, setAnswers] = useState<readonly { share: SharedBrief; reply: CareTeamReply }[]>(
    [],
  );
  const [doorChecks, setDoorChecks] = useState<readonly DoorCheckSummary[]>([]);
  const [notifications, setNotifications] = useState<NotificationState>(() =>
    services.notifier.permission(),
  );
  const [lockCred, setLockCred] = useState<LockCredential | null>(null);
  const [locked, setLocked] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const judgeRouter = useRef<JudgeRouter | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  /**
   * Bumped whenever the open workspace changes (another profile, another user, a wipe). An async
   * action captures it first and drops its result if it changed, so a late import, screening or
   * answer never lands in someone else's workspace or in a freshly wiped vault.
   */
  const workspace = useRef(0);
  const current = () => {
    const g = workspace.current;
    return () => g === workspace.current;
  };

  const nowIso = () => services.now().toISOString();
  const today = localIsoDate(services.now());

  // ---- open the vault of whoever is signed in: ledger and caregiver profiles (REC-14) ----
  useEffect(() => {
    if (!owner) return;
    let live = true;
    const main = services.openVault(owner);
    (async () => {
      const idx = parseProfiles(await main.get(PROFILES_KEY).catch(() => undefined));
      const cred = parseLock(await main.get(LOCK_KEY).catch(() => undefined));
      if (!live) return;
      // The lock is per account, kept with its ledger: locked from the moment the vault opens.
      setLockCred(cred);
      setLocked(cred !== null);
      await services.ledger.bind(main);
      if (!live) return;
      setMainVault(main);
      setProfiles(idx);
    })();
    return () => {
      live = false;
      void services.ledger.bind(null);
      setMainVault(null);
      setProfiles(null);
      setLockCred(null);
      setLocked(false);
    };
  }, [owner, services]);

  // ---- open the workspace in use: the account holder's own, or one profile's own vault ----
  const activeProfile = profiles?.active ?? null;
  const workspaceTagRef = useRef('');
  workspaceTagRef.current = owner && profiles ? `${owner}|${activeProfile ?? ''}` : '';
  useEffect(() => {
    if (!owner || !mainVault) return;
    let live = true;
    const v =
      activeProfile === null ? mainVault : services.openVault(profileOwner(owner, activeProfile));
    (async () => {
      let loaded = parsePatient(await v.get(PATIENT_KEY).catch(() => undefined));
      if (shouldAutoWipe(loaded, services.now())) {
        await v.wipe();
        loaded = EMPTY_PATIENT;
      }
      if (!live) return;
      setVault(v);
      setState({ ...loaded, lastUsedAt: services.now().toISOString() });
      setReady(true);
    })();
    return () => {
      live = false;
      workspace.current++;
      screenCache.current = null;
      abort.current?.abort();
      setVault(null);
      setReady(false);
      setState(EMPTY_PATIENT);
      setAnswers([]);
      setDoorChecks([]);
      setScreening({ running: false, event: null, stats: null });
    };
  }, [owner, mainVault, activeProfile, services]);

  // ---- persist every change at once (a reload right after a tap must not lose it) ----
  // Writes are serialized and newest-wins. Each queued write carries the vault it belongs to, so a
  // switch to another profile or user still saves the last edit into its own vault, and one
  // workspace's state can never land in another's. Only a wipe drops what is still queued.
  const saving = useRef<{
    running: boolean;
    next: { vault: VaultPort; state: PatientState } | null;
  }>({ running: false, next: null });
  useEffect(() => {
    if (!vault || !ready) return;
    const q = saving.current;
    q.next = { vault, state };
    if (q.running) return;
    q.running = true;
    void (async () => {
      while (q.next) {
        const item = q.next;
        q.next = null;
        await item.vault.set(PATIENT_KEY, item.state).catch(() => undefined);
      }
      q.running = false;
    })();
  }, [state, vault, ready]);

  // ---- app lock (PRV-09): locks again after a while in the background ----
  useEffect(() => {
    if (!lockCred) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      const now = services.now().getTime();
      if (document.visibilityState === 'hidden') hiddenAt = now;
      else if (hiddenAt !== null && now - hiddenAt >= LOCK_AFTER_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [lockCred, services]);

  // ---- ledger ----
  useEffect(() => {
    const refresh = () => void services.ledger.list().then(setLedger);
    refresh();
    return services.ledger.subscribe(refresh);
  }, [services]);

  // ---- trial programs from the loaded bundle ----
  const bundleVersion = trials.status === 'ready' ? trials.bundle.version : null;
  const programs = useTrialPrograms();

  // ---- on-device model readiness (PRV-07) ----
  const refreshModel = useCallback(async () => {
    setAvailability(await services.device.availability());
  }, [services]);
  useEffect(() => {
    void refreshModel();
  }, [refreshModel]);

  const update = useCallback((f: (s: PatientState) => PatientState) => setState((s) => f(s)), []);

  // ---- content-free counts (PRV-13, ECO-04): memory only, sent in one batch ----
  const routingBuf = useRef<RoutingEvent[]>([]);
  const impactBuf = useRef<ImpactEvent[]>([]);
  const lastBatch = useRef<number | null>(null);
  const telemetryOn = () =>
    stateRef.current.telemetryOptIn ?? settingsRef.current.telemetryEnabledDefault;
  // Demo screenings are synthetic: they never count toward the public totals.
  const impactOn = () =>
    !demoRef.current &&
    stateRef.current.impactOptIn === true &&
    settingsRef.current.features.impact_counters;
  const recordRouting = (e: RoutingEvent) => {
    if (!telemetryOn()) return;
    routingBuf.current = [...routingBuf.current, e].slice(-COUNTS_BUFFER_MAX);
  };
  const deviceEvent = (
    feature: RoutingEvent['feature'],
    started: number,
    fallback: CountedFallback,
    availability: ModelAvailability | null,
  ) =>
    recordRouting({
      feature,
      route: fallback === 'none' || fallback === 'malformed' ? 'ON_DEVICE' : 'RULES_ONLY',
      availability: countedAvailability(availability),
      latencyMs: services.now().getTime() - started,
      fallback,
    });
  const sendCounts = useRef<(force: boolean) => Promise<void>>(async () => undefined);
  sendCounts.current = async (force) => {
    const now = services.now().getTime();
    if (!force && !countsDue(lastBatch.current, now)) return;
    const routing = telemetryOn() ? batchRouting(routingBuf.current) : [];
    const impact = impactOn() ? batchImpact(impactBuf.current) : [];
    routingBuf.current = [];
    impactBuf.current = [];
    if (routing.length + impact.length === 0) return;
    lastBatch.current = now;
    for (const e of routing) await services.counts.routing(e);
    for (const e of impact) await services.counts.impact(e);
  };
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void sendCounts.current(false);
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  // ---- derived: confirmed facts → engine input → results and simulators ----
  const facts = useMemo(() => engineFacts(state.facts), [state.facts]);
  const profile: LocationProfile | null = useMemo(
    () =>
      state.travel
        ? { lat: state.travel.lat, lon: state.travel.lon, radiusKm: state.travel.radiusKm }
        : null,
    [state.travel],
  );
  const shortlistSize = settings.shortlistSize;
  const screenInput: ScreenInput = useMemo(
    () => ({
      facts,
      trials: programs,
      profile,
      verdicts: state.verdicts,
      now: today,
      config: { shortlistSize },
    }),
    [facts, programs, profile, state.verdicts, today, shortlistSize],
  );
  // Incremental re-screening (MAT-11): an edit re-checks only the trials it can affect.
  const screenCache = useRef<ScreenCache | null>(null);
  const insights: PatientInsights | null = useMemo(() => {
    if (programs.length === 0 || Object.keys(facts).length === 0) {
      screenCache.current = null;
      return null;
    }
    try {
      const inc = screenIncremental(screenCache.current, screenInput);
      screenCache.current = inc.cache;
      const results = inc.results;
      return {
        results,
        rechecked: { count: inc.rescreened.length, total: programs.length, full: inc.full },
        impacts: oneFactAway(screenInput, results),
        calendar: eligibilityCalendar(screenInput, results),
        nearMisses: nearMisses(screenInput, results),
      };
    } catch {
      screenCache.current = null;
      return null;
    }
  }, [screenInput, programs.length, facts]);
  const summary = useMemo(() => summarize(facts, today), [facts, today]);
  const programsById = useMemo(() => new Map(programs.map((p) => [p.nctId, p])), [programs]);

  // ---- Amendment Watch: compare groups after a new trial list ----
  useEffect(() => {
    if (!insights || bundleVersion === null || !ready) return;
    const groups: Record<string, Group> = {};
    for (const t of insights.results.trials) groups[t.nctId] = t.group;
    const s = stateRef.current;
    if (s.lastBundleVersion === bundleVersion && s.lastGroups) return;
    const changes =
      s.lastBundleVersion !== undefined && s.lastBundleVersion !== bundleVersion
        ? watchChanges(s.lastGroups, groups, bundleVersion, nowIso(), {
            programs: programsById,
            saved: s.saved,
          })
        : [];
    update((p) => ({
      ...p,
      lastGroups: groups,
      lastBundleVersion: bundleVersion,
      // A newer report about a trial replaces the older one.
      changes: [
        ...changes,
        ...p.changes.filter((c) => !changes.some((n) => n.nctId === c.nctId)),
      ].slice(0, 50),
    }));
  }, [insights, bundleVersion, ready, programsById]);

  // ---- actions ----
  const addCandidates = useCallback(
    (cands: readonly Candidate[], kind: SourceKind, label: string) => {
      const at = nowIso();
      update((s) => ({
        ...s,
        facts: forge(s.facts, cands, at),
        sources: [...s.sources, { kind, label, at, facts: new Set(cands.map((c) => c.id)).size }],
      }));
    },
    [update],
  );

  /** Runs the on-device Pathology Lens over notes the rules have read; adds only what they missed. */
  const lensPass = useCallback(
    async (
      notes: readonly {
        text: string;
        document: FactSource['document'];
        title?: string;
        date?: string;
        ref?: string;
      }[],
    ): Promise<Candidate[]> => {
      if (notes.length === 0) return [];
      const started = services.now().getTime();
      // Kill switch: the rules' findings stand without the model step (REC-07).
      if (!settingsRef.current.features.lens_model) {
        deviceEvent('lens', started, 'disabled', null);
        return [];
      }
      const availability = await services.device.availability();
      if (availability !== 'available') {
        deviceEvent('lens', started, 'unavailable', availability);
        return [];
      }
      const out: Candidate[] = [];
      for (const n of notes.slice(0, 12)) {
        const t0 = services.now().getTime();
        try {
          const reply = await services.device.readText(lensPrompt(n.text), lensSchema());
          out.push(...newOnly(readNote(n), validateLens(reply, n).candidates));
          deviceEvent('lens', t0, isJson(reply) ? 'none' : 'malformed', availability);
        } catch {
          // The rules' findings stand; the model is optional.
          deviceEvent('lens', t0, 'error', availability);
        }
      }
      return out;
    },
    [services],
  );

  const importBundleText = useCallback(
    async (text: string, label: string, kind: SourceKind): Promise<ImportSummary | ImportError> => {
      const still = current();
      try {
        const imp = mapFhir(parseFhirText(text), localIsoDate(services.now()));
        const extra = await lensPass(imp.notes);
        if (!still()) return 'NOTHING_FOUND';
        const all = [...imp.candidates, ...extra];
        if (all.length === 0) return 'NOTHING_FOUND';
        addCandidates(all, kind, label);
        update((s) => ({ ...s, timeline: imp.timeline }));
        return {
          facts: new Set(all.map((c) => c.id)).size,
          notes: imp.notes.length,
          fromModel: extra.length,
        };
      } catch (e) {
        return e instanceof FhirInputError ? e.code : 'NOT_FHIR';
      }
    },
    [addCandidates, lensPass, services, update],
  );

  // ---- caregiver profiles: one change at a time, always against the latest list ----
  const mainRef = useRef<VaultPort | null>(null);
  mainRef.current = mainVault;
  const profilesRef = useRef<ProfilesIndex | null>(null);
  profilesRef.current = profiles;
  const profileOps = useRef<Promise<unknown>>(Promise.resolve());
  const publishProfiles = (next: ProfilesIndex) => {
    profilesRef.current = next;
    setProfiles(next);
  };
  /** Applies a change to the profile list after every earlier one; null means no change. */
  const changeProfiles = (
    f: (idx: ProfilesIndex) => ProfilesIndex | null | Promise<ProfilesIndex | null>,
  ): Promise<boolean> => {
    const run = profileOps.current.then(async () => {
      const main = mainRef.current;
      const idx = profilesRef.current;
      if (!main || !idx) return false;
      const next = await f(idx);
      if (!next) return false;
      await main.set(PROFILES_KEY, next);
      publishProfiles(next);
      return true;
    });
    profileOps.current = run.catch(() => false);
    return run;
  };

  const actions: PatientActions = {
    async loadSample(id) {
      const s = samplePatient(id);
      if (!s) return { facts: 0, notes: 0, fromModel: 0 };
      // A sample replaces whatever is on the device: synthetic data never mixes with anything else.
      const at = nowIso();
      const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), localIsoDate(services.now()));
      const still = current();
      const zip = await services.zip();
      if (!still()) return { facts: 0, notes: 0, fromModel: 0 };
      const point = zip.lookup(s.zip);
      setState((prev) => ({
        ...EMPTY_PATIENT,
        privacy: prev.privacy,
        ...(prev.cloudConsentAt !== undefined && { cloudConsentAt: prev.cloudConsentAt }),
        autoWipeDays: prev.autoWipeDays,
        facts: forge({}, [...imp.candidates, ...s.intake], at),
        sources: [
          {
            kind: 'SAMPLE',
            label: s.name,
            at,
            facts: new Set(imp.candidates.map((c) => c.id)).size,
          },
        ],
        timeline: imp.timeline,
        travel: point ? { zip: s.zip, radiusKm: s.radiusKm, lat: point.lat, lon: point.lon } : null,
        changes: [],
        lastUsedAt: at,
        sampleId: s.id,
        // A demo is a synthetic patient, so it starts with the cloud backup on to show hybrid
        // inference: device first, then the de-identified cloud, each call in the ledger. The
        // person can switch to Device only on the Privacy page; a later sample keeps that choice.
        ...(isDemo &&
          prev.sampleId === undefined && { privacy: 'CLOUD_BACKUP', cloudConsentAt: at }),
      }));
      setScreening({ running: false, event: null, stats: null });
      return {
        facts: new Set(imp.candidates.map((c) => c.id)).size,
        notes: imp.notes.length,
        fromModel: 0,
      };
    },
    async importFhir(text, label, kind = 'FILE') {
      if (isDemo) return 'DEMO_ONLY';
      return importBundleText(text, label, kind);
    },
    async readReport(text, title) {
      if (isDemo) return 'DEMO_ONLY';
      const doc = {
        text,
        document: 'PATHOLOGY_REPORT' as const,
        title,
        date: localIsoDate(services.now()),
      };
      const rules = readNote(doc);
      const still = current();
      const extra = await lensPass([doc]);
      if (!still()) return 'NOTHING_FOUND';
      const all = [...rules, ...extra];
      if (all.length === 0) return 'NOTHING_FOUND';
      addCandidates(all, 'NOTE', title);
      return { facts: new Set(all.map((c) => c.id)).size, notes: 1, fromModel: extra.length };
    },
    async snapReport(image, title) {
      if (isDemo) return 'DEMO_ONLY';
      const started = services.now().getTime();
      if (!settingsRef.current.features.report_snap) {
        deviceEvent('snap', started, 'disabled', null);
        return 'DISABLED';
      }
      if (!/^image\/(?:jpeg|png)$/.test(image.type)) return 'NOT_AN_IMAGE';
      if (image.size > MAX_PHOTO_BYTES) return 'TOO_LARGE';
      const availability = await services.device.availability();
      if (availability !== 'available') {
        deviceEvent('snap', started, 'unavailable', availability);
        return 'MODEL_UNAVAILABLE';
      }
      const still = current();
      let candidates: Candidate[];
      try {
        // ONLY_ON_DEVICE: a document photo never goes to the cloud (§4).
        const reply = await services.device.readImage(photoPrompt(), image, lensSchema());
        deviceEvent('snap', started, isJson(reply) ? 'none' : 'malformed', availability);
        candidates = validateLens(reply, { document: 'REPORT_PHOTO', title }).candidates;
      } catch {
        deviceEvent('snap', started, 'error', availability);
        return 'UNREADABLE';
      }
      if (!still()) return 'UNREADABLE';
      if (candidates.length === 0) return 'NOTHING_FOUND';
      const words = await services.textLocator.read(image).catch(() => null);
      if (!still()) return 'UNREADABLE';
      addCandidates(candidates, 'PHOTO', title);
      return {
        facts: new Set(candidates.map((c) => c.id)).size,
        highlights: candidates.map((c) => ({
          fact: c.id,
          value: c.value,
          quote: c.source.quote ?? '',
          boxes: words && c.source.quote ? locateQuote(words.words, c.source.quote) : null,
        })),
        size: words ? { width: words.width, height: words.height } : null,
      };
    },
    confirm: (id) => update((s) => ({ ...s, facts: confirmFact(s.facts, id, nowIso()) })),
    confirmAll: () => update((s) => ({ ...s, facts: confirmAll(s.facts, nowIso()) })),
    setFact: (id, input) =>
      update((s) => ({ ...s, facts: setFact(s.facts, id, input, 'PATIENT', nowIso()) })),
    remove: (id) => update((s) => ({ ...s, facts: removeFact(s.facts, id) })),
    resolve: (id, choice) =>
      update((s) => ({ ...s, facts: resolveConflict(s.facts, id, choice, nowIso()) })),
    applyTimeline: (t) =>
      update((s) => {
        const at = nowIso();
        // The patient confirmed the timeline: its facts are theirs.
        let f = forge(s.facts, timelineCandidates(t, localIsoDate(services.now())), at);
        for (const c of timelineCandidates(t, localIsoDate(services.now())))
          f = confirmFact(f, c.id, at);
        return { ...s, timeline: t, facts: f };
      }),
    async setTravel(raw, radiusKm) {
      const zip5 = normalizeZip(raw);
      if (!zip5) return 'ZIP_INVALID';
      const still = current();
      const point = (await services.zip()).lookup(zip5);
      if (!point) return 'ZIP_UNKNOWN';
      if (!still()) return null;
      const travel: TravelProfile = { zip: zip5, radiusKm, lat: point.lat, lon: point.lon };
      update((s) => ({ ...s, travel }));
      return null;
    },
    clearTravel: () => update((s) => ({ ...s, travel: null })),
    setPrivacy: (mode) => {
      if (mode === 'DEVICE_ONLY') {
        // Takes effect immediately, even mid-screening (PRV-01).
        abort.current?.abort();
        update((s) => ({ ...s, privacy: 'DEVICE_ONLY' }));
      } else {
        update((s) => ({ ...s, privacy: 'CLOUD_BACKUP', cloudConsentAt: nowIso() }));
      }
    },
    async runScreening() {
      if (screening.running || programs.length === 0) return;
      abort.current?.abort();
      const ctrl = new AbortController();
      abort.current = ctrl;
      const still = current();
      setScreening({ running: true, event: null, stats: null });
      try {
        // Demo: answers prepared in advance for the synthetic patient replace model calls; anything
        // left goes to the live judge, with the dial deciding device only or device then cloud.
        let verdicts = stateRef.current.verdicts;
        let prepared = 0;
        let packMissing = false;
        let preparedBy: string | undefined;
        const preparedKeys: string[] = [];
        if (isDemo && bundleVersion !== null && !judgeRouter.current?.handlesDemoPack) {
          const pack = parseDemoPack(await services.demoPack(bundleVersion).catch(() => null));
          packMissing = !packAvailable(
            pack,
            bundleVersion,
            services.now(),
            stateRef.current.sampleId,
          );
          const pv = packVerdicts(
            pack,
            stateRef.current.sampleId,
            facts,
            bundleVersion,
            services.now(),
            today,
          );
          if (pv) {
            prepared = Object.keys(pv).length;
            for (const q of Object.keys(pv)) if (!Object.hasOwn(verdicts, q)) preparedKeys.push(q);
            verdicts = { ...pv, ...verdicts };
            preparedBy = pack?.model;
          }
        }
        const availability = await services.device.availability().catch(() => null);
        const deviceAudit = services.judge.audit?.bind(services.judge);
        const out = await runScreening({
          facts,
          programs,
          profile,
          verdicts,
          now: today,
          shortlistSize: settingsRef.current.shortlistSize,
          batchSize: settingsRef.current.judgeBatchSize,
          mode: stateRef.current.privacy,
          judge: {
            // The dial is re-read on every call, so switching it off stops the cloud at once.
            judge: async (sum, batch, _mode, opts) => {
              const t0 = services.now().getTime();
              const mode = stateRef.current.privacy;
              const router = judgeRouter.current;
              // A hybrid retry is the cloud rung itself, so it skips the family-device ladder.
              const r =
                router && opts?.cloud !== true
                  ? await router.judge(sum, batch, mode, services.judge)
                  : await services.judge.judge(sum, batch, mode, opts);
              recordRouting({
                feature: 'judge',
                ...judgeOutcome(r.reply, r.source),
                availability: countedAvailability(availability),
                latencyMs: services.now().getTime() - t0,
              });
              return r;
            },
            // On-device audit of this device's answers. A family device audits its own answers
            // and sends the readings back with them; the cloud's are never audited.
            ...(deviceAudit && { audit: deviceAudit }),
          },
          signal: ctrl.signal,
          onEvent: (event) => setScreening((r) => ({ ...r, event })),
          onCheckpoint: (verdicts) => {
            if (still()) update((s) => ({ ...s, verdicts }));
          },
        });
        // The workspace changed while this ran (another profile, sign-out, a wipe): drop it all.
        if (!still()) return;
        const by: Record<string, VerdictSource> = { ...stateRef.current.verdictBy };
        for (const q of preparedKeys) by[q] = 'PREPARED';
        Object.assign(by, out.sources);
        update((s) => ({
          ...s,
          verdicts: out.verdicts,
          verdictBy: by,
          ...(preparedBy !== undefined && { preparedBy }),
          lastScreening: {
            at: nowIso(),
            trials: out.stats.trials,
            judgedOnDevice: out.stats.judgedOnDevice,
            judgedInCloud: out.stats.judgedInCloud,
            ...(out.stats.judgedOnFamily !== undefined && {
              judgedOnFamily: out.stats.judgedOnFamily,
            }),
            unknown: out.stats.unknown,
            bundleVersion,
          },
        }));
        const stats = isDemo ? { ...out.stats, prepared, packMissing } : out.stats;
        setScreening({ running: false, event: { phase: 'DONE', stats }, stats });
        // One batch per screening: how its model calls were routed, and (opt-in) that it ran.
        if (impactOn()) impactBuf.current = [...impactBuf.current, 'screening_run'];
        void sendCounts.current(true);
        // Criteria Pressure Map: one randomized category, only with opt-in, never from a demo.
        const s = stateRef.current;
        if (
          settingsRef.current.features.pressure_map &&
          pressureDue(s.pressureOptIn === true, s.pressureSentAt, isDemo, services.now())
        ) {
          const report = pressureReport(
            screen({ ...screenInput, verdicts: out.verdicts }),
            services.random,
            s.pressureMemo,
          );
          if (report) {
            // Keep the permanent answer whether or not the send succeeds.
            update((p) => ({ ...p, pressureMemo: report.memo }));
            void services.pressure.send(report.send).then((r) => {
              if (r !== 'FAILED' && still()) update((p) => ({ ...p, pressureSentAt: nowIso() }));
            });
          }
        }
      } catch {
        setScreening((r) => ({ ...r, running: false }));
      }
    },
    cancelScreening: () => abort.current?.abort(),
    doorCheck: (q, newLine = true) => {
      if (!insights) return null;
      const open = insights.results.trials.filter((t) => t.group !== 'NOT_A_MATCH').length;
      try {
        return runDoorCheck(screenInput, programs, q, open, newLine);
      } catch {
        return null;
      }
    },
    rememberDoorCheck: (s) =>
      setDoorChecks((list) =>
        [s, ...list.filter((x) => x.therapyClass !== s.therapyClass)].slice(0, 3),
      ),
    doorChecks,
    toggleSaved: (nctId) => update((s) => toggleSaved(s, nctId)),
    setTrialNote: (nctId, note) =>
      update((s) => {
        const trialNotes = { ...s.trialNotes };
        if (note.trim() === '') delete trialNotes[nctId];
        else trialNotes[nctId] = note.slice(0, 2000);
        return { ...s, trialNotes };
      }),
    async downloadModel() {
      setProgress(0);
      const a = await services.device.download((f) => setProgress(f));
      setAvailability(a);
      setProgress(null);
    },
    refreshModel,
    buildBrief: (extra) =>
      insights
        ? withAgenda(
            buildBrief({
              facts: state.facts,
              results: insights.results,
              programs,
              impacts: insights.impacts,
              calendar: insights.calendar,
              doorChecks,
              createdAt: nowIso(),
              bundleVersion,
              near: state.travel ? { lat: state.travel.lat, lon: state.travel.lon } : null,
              crossroads: state.crossroadsBrief,
              ...(state.pulse && { pulse: { checkins: state.pulse.checkins, today } }),
            }),
            extra,
          )
        : null,
    updateVisitLoop: (f) =>
      update((s) => ({ ...s, visitLoop: f(s.visitLoop ?? EMPTY_VISIT_LOOP) })),
    saveConfirmedFacts: (cands, kind, label) => {
      if (cands.length === 0) return;
      const at = nowIso();
      update((s) => {
        // The patient confirmed each value against its quote: it is theirs now, with its source.
        let f = s.facts;
        for (const c of cands) f = setFact(f, c.id, c, 'PATIENT', at, c.source);
        return {
          ...s,
          facts: f,
          sources: [...s.sources, { kind, label, at, facts: new Set(cands.map((c) => c.id)).size }],
        };
      });
    },
    async shareBrief(extra) {
      if (!settingsRef.current.features.share_link) throw new Error('turned-off');
      const brief = actions.buildBrief(extra);
      if (!brief) throw new Error('no-brief');
      const still = current();
      const ref = await services.relay.share(brief, BRIEF_TTL_DAYS);
      const share: SharedBrief = {
        id: ref.id,
        key: ref.key,
        expiresAt: ref.expiresAt,
        createdAt: nowIso(),
      };
      if (still()) update((s) => ({ ...s, shares: [share, ...s.shares].slice(0, 10) }));
      actions.recordImpact('brief_shared');
      return share;
    },
    async checkAnswers() {
      const still = current();
      const now = services.now().getTime();
      const active = stateRef.current.shares.filter((s) => Date.parse(s.expiresAt) > now);
      const found: { share: SharedBrief; reply: CareTeamReply }[] = [];
      for (const share of active) {
        try {
          for (const raw of await services.relay.answers(share)) {
            const reply = parseReply(raw);
            if (reply && (reply.answers.length > 0 || reply.note !== undefined))
              found.push({ share, reply });
          }
        } catch {
          // Offline: try again next time.
        }
      }
      if (still()) setAnswers(found);
      return found.reduce((n, f) => n + f.reply.answers.length, 0);
    },
    applyAnswer: (share, a) => {
      const source: FactSource = {
        document: 'CARE_TEAM',
        date: localIsoDate(services.now()),
        ref: `brief/${share.id}`,
      };
      update((s) => ({
        ...s,
        facts: setFact(
          s.facts,
          a.fact,
          { value: a.value, ...(a.observedAt !== undefined && { observedAt: a.observedAt }) },
          'CARE_TEAM',
          nowIso(),
          source,
        ),
      }));
    },
    markReviewed: (share) =>
      update((s) => ({
        ...s,
        shares: s.shares.map((x) => (x.id === share.id ? { ...x, reviewedAt: nowIso() } : x)),
      })),
    setAutoWipe: (days) => update((s) => ({ ...s, autoWipeDays: days })),
    markAirplaneOffered: () => update((s) => ({ ...s, airplaneOffered: true })),
    dismissChanges: () => update((s) => ({ ...s, changes: [] })),
    workspaceGuard: () => current(),
    workspaceTag: () => workspaceTagRef.current,
    updateResults: (f) =>
      update((s) => {
        const out = f(s.results, s.facts);
        return {
          ...s,
          results: out.results,
          ...(out.facts !== undefined && { facts: out.facts }),
          ...(out.source !== undefined && { sources: [...s.sources, out.source] }),
        };
      }),
    connectPortal: (returnPath) => services.portal.connect(returnPath, workspaceTagRef.current),
    portalReturning: () => services.portal.isReturning(),
    async completePortal() {
      // The only portal wired up is the SMART Health IT sandbox (synthetic patients), so the demo may use it.
      const text = await services.portal.complete(workspaceTagRef.current);
      return importBundleText(text, 'SMART Health IT', 'PORTAL');
    },
    sendReport: (r) => services.reports.send(r),
    updatePulse: (f) => update((s) => ({ ...s, pulse: f(s.pulse) })),
    answerInterview: (id, input, quote) =>
      update((s) => ({
        ...s,
        facts: setFact(s.facts, id, input, 'PATIENT', nowIso(), {
          document: 'INTAKE',
          date: localIsoDate(services.now()),
          ...(quote !== undefined && quote.trim() !== '' && { quote: quote.trim().slice(0, 300) }),
        }),
      })),
    async readInterviewAnswer(id, raw) {
      const text = raw.replace(/\s+/g, ' ').trim().slice(0, MAX_ANSWER_CHARS);
      if (text.length === 0) return 'NOT_FOUND';
      const started = services.now().getTime();
      // Kill switch: the structured form still works without the model (REC-12).
      if (!settingsRef.current.features.interview_model) {
        deviceEvent('interview', started, 'disabled', null);
        return 'UNAVAILABLE';
      }
      const availability = await services.device.availability();
      if (availability !== 'available') {
        deviceEvent('interview', started, 'unavailable', availability);
        return 'UNAVAILABLE';
      }
      try {
        // Device-only port: the person's own words never reach the cloud.
        const reply = await services.device.readText(interviewPrompt(id, text), interviewSchema());
        deviceEvent('interview', started, isJson(reply) ? 'none' : 'malformed', availability);
        return validateInterview(id, reply, text) ?? 'NOT_FOUND';
      } catch {
        deviceEvent('interview', started, 'error', availability);
        return 'NOT_FOUND';
      }
    },
    setPressureOptIn: (on) =>
      update((s) => ({ ...s, pressureOptIn: on, ...(on ? {} : { pressureSentAt: undefined }) })),
    async askTrial(nctId, raw) {
      const program = programsById.get(nctId);
      const question = cleanQuestion(raw);
      if (!program || !question) return 'EMPTY';
      const started = services.now().getTime();
      if (!settingsRef.current.features.trial_qa) {
        deviceEvent('qa', started, 'disabled', null);
        return 'UNAVAILABLE';
      }
      const availability = await services.device.availability();
      if (availability !== 'available') {
        deviceEvent('qa', started, 'unavailable', availability);
        return 'UNAVAILABLE';
      }
      const sources = qaSources(program);
      try {
        // readText is the device-only port: it can never fall back to the cloud.
        const reply = await services.device.readText(qaPrompt(sources, question), qaSchema());
        deviceEvent('qa', started, isJson(reply) ? 'none' : 'malformed', availability);
        return validateQa(reply, sources);
      } catch {
        deviceEvent('qa', started, 'error', availability);
        return { kind: 'NOT_FOUND' };
      }
    },
    saveCrossroads: (sc) =>
      update((s) => ({ ...s, crossroads: saveScenario(parseScenarios(s.crossroads), sc) })),
    removeCrossroads: (id) =>
      update((s) => ({
        ...s,
        crossroads: parseScenarios(s.crossroads).filter((x) => x.id !== id),
      })),
    setCrossroadsBrief: (b) =>
      update((s) => {
        const next: PatientState = { ...s };
        delete (next as { crossroadsBrief?: KeepDoorsOpenBrief }).crossroadsBrief;
        return b ? { ...next, crossroadsBrief: b } : next;
      }),
    async narrateCrossroads(table, language) {
      const availability = await services.device.availability();
      if (availability !== 'available') return 'UNAVAILABLE';
      try {
        // readText is the device-only port: the table never goes to the cloud.
        const reply = await services.device.readText(
          narrativePrompt(table, language),
          narrativeSchema(),
        );
        return validateNarrative(reply, table);
      } catch {
        return [];
      }
    },
    setTelemetryOptIn: (on) => {
      if (!on) routingBuf.current = [];
      update((s) => ({ ...s, telemetryOptIn: on }));
    },
    setImpactOptIn: (on) => {
      if (!on) impactBuf.current = [];
      update((s) => ({ ...s, impactOptIn: on }));
    },
    lockSupport: () => services.lock.support(),
    async enableLock(label) {
      const main = mainRef.current;
      if (!main) return false;
      const cred = await services.lock.enroll(label);
      if (!cred) return false;
      await main.set(LOCK_KEY, cred);
      setLockCred(cred);
      setLocked(false);
      return true;
    },
    async disableLock() {
      const main = mainRef.current;
      if (!main || !lockCred) return false;
      if (!(await services.lock.verify(lockCred))) return false;
      await main.delete(LOCK_KEY);
      setLockCred(null);
      setLocked(false);
      return true;
    },
    async unlock() {
      if (!lockCred) {
        setLocked(false);
        return true;
      }
      const ok = await services.lock.verify(lockCred);
      if (ok) setLocked(false);
      return ok;
    },
    lockNow: () => {
      if (lockCred) setLocked(true);
    },
    async airplaneChallenge() {
      // Offline means both: the browser says so, or a content-free probe gets no answer.
      const c = services.connectivity;
      if (c.online() && (await c.probe())) return { kind: 'ONLINE' };
      if (programs.length === 0) return { kind: 'NO_TRIALS' };
      if (Object.keys(facts).length === 0) return { kind: 'NO_FACTS' };
      const before = await services.ledger.list();
      await actions.runScreening();
      const after = await services.ledger.list();
      update((s) => ({ ...s, airplaneOffered: true }));
      return { kind: 'DONE', proof: airplaneProof(before, after, programs.length) };
    },
    online: () => services.connectivity.online(),
    onConnectivityChange: (listener) => services.connectivity.subscribe(listener),
    toggleReminder: (nctId, date) =>
      update((s) => ({ ...s, reminders: toggleInList(s.reminders ?? [], nctId, date, nowIso()) })),
    dismissReminder: (nctId) =>
      update((s) => ({ ...s, reminders: (s.reminders ?? []).filter((r) => r.nctId !== nctId) })),
    async requestNotifications() {
      const p = await services.notifier.request();
      setNotifications(p);
      return p;
    },
    notifyDueReminders(title, body) {
      const due = dueReminders(stateRef.current.reminders ?? [], today);
      if (due.length === 0) return 0;
      services.notifier.show(title, body);
      const ids = due.map((r) => r.nctId);
      update((s) => ({ ...s, reminders: markNotified(s.reminders ?? [], ids, nowIso()) }));
      return due.length;
    },
    setJudgeRouter: (router) => {
      judgeRouter.current = router;
    },
    recordImpact: (event) => {
      if (!impactOn()) return;
      impactBuf.current = [...impactBuf.current, event];
      // A share or a tap goes with the next batch (after a screening, or when the page hides).
      void sendCounts.current(false);
    },
    addProfile: (label) =>
      changeProfiles((idx) => addToProfiles(idx, label, newProfileId(services.random), nowIso())),
    switchProfile: async (id) => {
      await changeProfiles((idx) => (id === idx.active ? null : switchInProfiles(idx, id)));
    },
    renameProfile: async (id, label) => {
      await changeProfiles((idx) => renameInProfiles(idx, id, label));
    },
    removeProfile: async (id) => {
      if (!owner) return;
      await changeProfiles(async (idx) => {
        let cur = idx;
        // Close it first if it is open, so nothing more is written to it; then erase that
        // person's vault (key first, then data) and forget the profile.
        if (cur.active === id) {
          saving.current.next = null;
          cur = switchInProfiles(cur, null);
          publishProfiles(cur);
        }
        await services.openVault(profileOwner(owner, id)).wipe();
        return removeFromProfiles(cur, id);
      });
    },
    async wipe() {
      // Runs in the profile queue, so no profile can be added while everything is erased.
      const run = profileOps.current.then(async () => {
        abort.current?.abort();
        workspace.current++;
        saving.current.next = null;
        // Detach the open workspace first, so nothing is saved back into a vault being erased.
        setVault(null);
        setReady(false);
        await services.ledger.bind(null);
        const main = mainRef.current;
        const list = profilesRef.current?.list ?? [];
        // Panic Wipe erases every workspace on this device: each profile's vault, then the account's.
        if (owner) for (const p of list) await services.openVault(profileOwner(owner, p.id)).wipe();
        if (main) await main.wipe();
        setLockCred(null);
        setLocked(false);
        setState({ ...EMPTY_PATIENT });
        setAnswers([]);
        setDoorChecks([]);
        setScreening({ running: false, event: null, stats: null });
        if (owner) {
          const fresh = services.openVault(owner);
          await services.ledger.bind(fresh);
          mainRef.current = fresh;
          setMainVault(fresh);
          publishProfiles(EMPTY_PROFILES);
        }
      });
      profileOps.current = run.catch(() => undefined);
      await run;
    },
  };

  const value: PatientContextValue = {
    ready: ready && owner !== null,
    isDemo,
    state,
    counts: countFacts(state.facts),
    now: today,
    programs,
    programsById,
    insights,
    summary,
    screening,
    device: { availability, progress },
    ledger,
    answers,
    profiles: profiles ?? EMPTY_PROFILES,
    notifications,
    lock: { enabled: lockCred !== null, locked: locked && lockCred !== null },
    counting: {
      telemetry: state.telemetryOptIn ?? settings.telemetryEnabledDefault,
      impact: !isDemo && state.impactOptIn === true && settings.features.impact_counters,
    },
    actions,
  };
  return <PatientContext.Provider value={value}>{children}</PatientContext.Provider>;
}

export function usePatient(): PatientContextValue {
  const v = useContext(PatientContext);
  if (!v) throw new Error('usePatient must be used inside <PatientProvider>.');
  return v;
}
