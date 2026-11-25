// Ports the patient side needs from infrastructure (architecture §6.3). The application decides;
// infra stores, encrypts, talks to the model and records every network request.
import type {
  DeidentifiedSummary,
  JudgeBatch,
  JudgeQuestion,
  JudgeReply,
  JudgeRung,
} from '../../domain';
import type { OcrWord } from '../../records/notes/locate';

// ---------- Vault (PRV-09) ----------

/** Encrypted local store for everything private. One vault per signed-in user (or demo instance). */
export interface VaultPort {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** Panic Wipe (PRV-10): deletes the key first, then the store. */
  wipe(): Promise<void>;
}

// ---------- Privacy ledger (PRV-03) ----------

export type DataClass = 'PUBLIC' | 'DEIDENTIFIED' | 'ENCRYPTED' | 'NONE';

export type LedgerPurpose =
  | 'TRIAL_LIST_CHECK'
  | 'TRIAL_LIST_DOWNLOAD'
  | 'MODEL_ON_DEVICE'
  | 'MODEL_CLOUD_BACKUP'
  | 'MODEL_DOWNLOAD'
  | 'BRIEF_UPLOAD'
  | 'BRIEF_ANSWERS'
  | 'BRIEF_DELETE'
  | 'RECORDS_PORTAL'
  | 'PROBLEM_REPORT'
  | 'PRESSURE_REPORT'
  | 'PRESSURE_MAP'
  | 'REMOTE_CONFIG'
  | 'SIGN_IN'
  | 'APP_CHECK'
  /** PRV-13: content-free routing counts (opt-out, no prompts, facts or trial IDs). */
  | 'USAGE_COUNTS'
  /** ECO-04: one public tally ("a screening ran"), opt-in. */
  | 'IMPACT_COUNT'
  /** PRV-04: a content-free check that the network is reachable. */
  | 'CONNECTIVITY_PROBE'
  /** RBC-06: the public test explainer (a test's public name only; PREFER_IN_CLOUD). */
  | 'MODEL_PUBLIC_EXPLAINER'
  /** Visit Loop: the public drug explainer (a medicine's public name only; PREFER_IN_CLOUD). */
  | 'MODEL_PUBLIC_DRUG_EXPLAINER'
  /** Hearth (PRV-14): pairing a family device, end-to-end encrypted. */
  | 'HEARTH_PAIRING'
  /** Hearth: the circle's shared, end-to-end-encrypted documents (facts, results, alerts). */
  | 'HEARTH_SYNC'
  /** Hearth: the de-identified judge batch, encrypted to a family device's key. */
  | 'HEARTH_RELAY_REQUEST'
  /** Hearth: verdicts coming back from the family device (encrypted). */
  | 'HEARTH_RELAY_VERDICTS'
  /** Hearth: this device answered a family member's judge batch with its own on-device model. */
  | 'HEARTH_RELAY_SERVE'
  /** Hearth: setting up a direct, encrypted link to a family device (signals and the STUN lookup). */
  | 'HEARTH_DIRECT'
  /** Hearth push: this device's Cloud Messaging token, under a random slot (no content, no uid). */
  | 'HEARTH_PUSH_REGISTRATION'
  /** Hearth push: "something changed", so the circle's other devices get a generic notice. */
  | 'HEARTH_PUSH_PING';

export interface LedgerEntry {
  readonly id: string;
  /** ISO timestamp. */
  readonly at: string;
  /** Destination host; "this device" for on-device model calls. */
  readonly host: string;
  readonly purpose: LedgerPurpose;
  /** Bytes sent off the device (0 for on-device work). */
  readonly bytesOut: number;
  readonly bytesIn: number;
  readonly dataClass: DataClass;
  /** Whether the request carried anything derived from the patient. */
  readonly carriesPatientData: boolean;
  /** Hearth privacy ladder: which rung a judge call used, when it is a judge call. */
  readonly rung?: JudgeRung;
}

export type NewLedgerEntry = Omit<LedgerEntry, 'id' | 'at'>;

export interface LedgerPort {
  /** Appends before the request is sent (architecture §6.3). */
  append(entry: NewLedgerEntry): Promise<void>;
  list(): Promise<readonly LedgerEntry[]>;
  subscribe(listener: () => void): () => void;
}

// ---------- Models (ADR-06: two ports, deliberately) ----------

export type ModelAvailability =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable'
  /** The browser has no on-device model API at all. */
  | 'unsupported';

export type InferenceSource = 'ON_DEVICE' | 'IN_CLOUD';

/**
 * Where one soft-question answer came from (the evidence trail labels each with it). PREPARED is
 * the demo pack: answered in advance for a synthetic patient. RULES: settled without a model.
 */
export type VerdictSource = 'RULES' | 'PREPARED' | 'ON_DEVICE' | 'FAMILY_DEVICE' | 'IN_CLOUD';
export type VerdictSources = Readonly<Record<string, VerdictSource>>;

/** Privacy Dial (PRV-01): the patient's setting *is* the judge's inference mode. */
export type PrivacyMode = 'DEVICE_ONLY' | 'CLOUD_BACKUP';

export interface JudgeResult {
  readonly reply: JudgeReply;
  /** null when the call failed before any model answered. */
  readonly source: InferenceSource | null;
  /** Hearth: the ladder rung that answered (absent = this device or the cloud, as before). */
  readonly rung?: JudgeRung;
  /**
   * Hearth: the family device's own audit of its answers, by question hash, when it ran the audit
   * (absent: not audited). A definite answer with no audit reply here fails closed to Unknown.
   */
  readonly audits?: Readonly<Record<string, JudgeReply>>;
}

/**
 * The judge. Its prompt can only be built from a DeidentifiedSummary and public questions, so
 * nothing else about the patient can reach an instance that may fall back to the cloud.
 */
export interface JudgeOptions {
  /**
   * Hybrid retry: ask the cloud model directly (ONLY_IN_CLOUD), for questions a device answered
   * badly. Honoured only when `mode` is CLOUD_BACKUP and the Remote Config kill switch allows it.
   */
  readonly cloud?: boolean;
}

export interface JudgePort {
  judge(
    summary: DeidentifiedSummary,
    batch: JudgeBatch,
    mode: PrivacyMode,
    options?: JudgeOptions,
  ): Promise<JudgeResult>;
  /**
   * On-device audit (domain/engine/audit.ts): asks this device's model one question again with the
   * stricter audit prompt, ONLY_ON_DEVICE whatever the dial says. Absent where no on-device model
   * can run it (then device answers are not audited).
   */
  audit?(summary: DeidentifiedSummary, question: JudgeQuestion): Promise<JudgeResult>;
}

/**
 * Hearth privacy ladder (PRV-14): when set, every judge call goes through it, so it can use a
 * trusted family device before the cloud. It calls `local` for this device and the cloud rungs.
 */
export interface JudgeRouter {
  /** Demo: the simulated family laptop answers the prepared demo questions itself. */
  readonly handlesDemoPack: boolean;
  judge(
    summary: DeidentifiedSummary,
    batch: JudgeBatch,
    mode: PrivacyMode,
    local: JudgePort,
  ): Promise<JudgeResult>;
}

/** Always ONLY_ON_DEVICE, whatever the Privacy Dial says (Pathology Lens, Report Snap). */
export interface DeviceModelPort {
  availability(): Promise<ModelAvailability>;
  /** Starts or resumes the model download; must follow a user gesture (PLT-03). */
  download(onProgress: (fraction: number) => void): Promise<ModelAvailability>;
  /** Reads private text on the device. Throws when no on-device model is available. */
  readText(prompt: string, schema: object): Promise<string>;
  /** Reads a photo of a report on the device (Report Snap). */
  readImage(prompt: string, image: Blob, schema: object): Promise<string>;
}

// ---------- Encrypted brief relay (CARE-02/03, architecture §7.2) ----------

export interface SealedBriefRef {
  /** Firestore document ID: 128 random bits, base64url. */
  readonly id: string;
  /** 256-bit AES-GCM key, base64url. Only ever placed in the link's #fragment. */
  readonly key: string;
  readonly expiresAt: string;
}

export type OpenBriefError = 'NOT_FOUND' | 'EXPIRED' | 'BAD_KEY' | 'OFFLINE';

export interface BriefRelayPort {
  /** Encrypts on the device and uploads ciphertext only. */
  share(brief: unknown, ttlDays: number): Promise<SealedBriefRef>;
  /** Decrypts every answer the care team sent for this brief (unvalidated JSON). */
  answers(ref: Pick<SealedBriefRef, 'id' | 'key'>): Promise<readonly unknown[]>;
  /** Clinician side: fetch and decrypt a brief. */
  open(
    id: string,
    key: string,
  ): Promise<{ brief: unknown; expiresAt: string } | { error: OpenBriefError }>;
  /** Clinician side: encrypt and send answers. */
  reply(id: string, key: string, reply: unknown): Promise<void>;
}

// ---------- ZIP lookup (gap G9) ----------

export interface ZipLookupPort {
  lookup(zip5: string): { lat: number; lon: number } | null;
}

// ---------- Patient portal (REC-03) ----------

export interface PortalPort {
  /**
   * Redirects to the portal's sign-in (SMART on FHIR standalone launch). `workspace` is the open
   * workspace's opaque tag: the sign-in may finish only in that workspace.
   */
  connect(returnPath: string, workspace: string): Promise<void>;
  /** The page was opened by the portal's redirect. */
  isReturning(): boolean;
  /**
   * Finishes sign-in and returns the patient's records as JSON text (an array of resources).
   * Rejects, before any token is asked for, when `workspace` is not the one that started it.
   */
  complete(workspace: string): Promise<string>;
}

// ---------- Problem reports (OPS-02) ----------

export interface ProblemReport {
  readonly nctId: string;
  readonly category: 'RULE' | 'SITE' | 'OTHER';
  readonly comment?: string;
}

export interface ReportsPort {
  send(report: ProblemReport): Promise<void>;
}

// ---------- Criteria Pressure Map (ECO-02) ----------

export type PressureSendResult = 'SENT' | 'TOO_SOON' | 'FAILED';

export interface PressurePort {
  /** Sends ONE category that was already randomized on the device. */
  send(randomizedCategory: string): Promise<PressureSendResult>;
  /** The public totals (raw counts per category), or null when unavailable. */
  totals(): Promise<Readonly<Record<string, number>> | null>;
}

// ---------- Content-free counts (PRV-13, ECO-04; contract C5) ----------

export type CountedFeature = 'judge' | 'lens' | 'snap' | 'interview' | 'qa';
export type CountedRoute = 'ON_DEVICE' | 'IN_CLOUD' | 'RULES_ONLY';
export type CountedAvailability =
  'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unknown';
export type CountedFallback =
  'none' | 'timeout' | 'busy' | 'quota' | 'malformed' | 'unavailable' | 'disabled' | 'error';

/** Which route one kind of model call took. Nothing about the person or the trials. */
export interface RoutingEvent {
  readonly feature: CountedFeature;
  readonly route: CountedRoute;
  readonly availability: CountedAvailability;
  readonly latencyMs: number;
  readonly fallback: CountedFallback;
}

export type ImpactEvent = 'screening_run' | 'brief_shared' | 'contact_tap';

export type CountSendResult = 'SENT' | 'TOO_SOON' | 'FAILED';

export interface CountsPort {
  /** routingTelemetry callable, through the egress module (ledger: public, content-free). */
  routing(event: RoutingEvent): Promise<CountSendResult>;
  /** impactCount callable, through the egress module (ledger: public, content-free). */
  impact(event: ImpactEvent): Promise<CountSendResult>;
}

// ---------- Connectivity (PRV-04 Airplane Challenge) ----------

export interface ConnectivityPort {
  /** The browser's own view (navigator.onLine). */
  online(): boolean;
  /** A real, content-free check through the egress module. */
  probe(): Promise<boolean>;
  /** Calls `listener` when the browser goes online or offline. Returns unsubscribe. */
  subscribe(listener: () => void): () => void;
}

// ---------- Notifications (MAT-07 reminders; quiet text only, PRV-11) ----------

export type NotificationState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface NotifierPort {
  permission(): NotificationState;
  /** Asks the browser; must follow a user gesture. */
  request(): Promise<NotificationState>;
  /** Shows one notification with the given (quiet) text. False when not allowed. */
  show(title: string, body: string, options?: NotifyOptions): boolean;
}

export interface NotifyOptions {
  /** Notifications with the same tag replace each other (each feature has its own). */
  readonly tag?: string;
  /** A tap on the notification: the app comes to the front, then this runs. */
  readonly onClick?: () => void;
}

// ---------- App lock (PRV-09): the device's own fingerprint, face or PIN (WebAuthn) ----------

export type LockSupport = 'available' | 'no-platform-authenticator' | 'unsupported';

/** A passkey on this device, created only to lock this workspace. Not a sign-in. */
export interface LockCredential {
  readonly credentialId: string;
  /** SubjectPublicKeyInfo (base64url) and COSE algorithm, to check each unlock on the device. */
  readonly publicKey: string;
  readonly alg: -7 | -257;
  readonly createdAt: string;
}

export interface LockPort {
  support(): Promise<LockSupport>;
  /** Creates a platform passkey that requires user verification; null if cancelled. */
  enroll(label: string): Promise<LockCredential | null>;
  /** Asks for the fingerprint, face or PIN, and checks the signed answer on the device. */
  verify(credential: LockCredential): Promise<boolean>;
}

// ---------- Report Snap word positions (REC-08): the browser's own on-device text detector ----------

export interface PhotoWords {
  /** The photo's size in pixels; boxes are in the same pixels. */
  readonly width: number;
  readonly height: number;
  readonly words: readonly OcrWord[];
}

export interface TextLocatorPort {
  /** Finds the words on a photo, on this device. Null where the browser has no text detector. */
  read(image: Blob): Promise<PhotoWords | null>;
}
