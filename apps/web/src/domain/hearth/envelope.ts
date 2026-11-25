// Hearth message envelope (format hearth-1), shared by web, Android and iOS and checked by the
// conformance vectors in packages/conformance/hearth.
//
// Firestore holds capability mailboxes: circles/{128-bit id}/{box}/{doc} = { ct, iv, v, updatedAt,
// expireAt, rk? }. Nothing readable. Everything below lives INSIDE the ciphertext, and every reader
// parses it strictly: anything unexpected is dropped, never guessed at.
import { isLwwTime, type LwwField, type LwwMap } from './lww';

export const HEARTH_FORMAT = 1;

/** The four mailboxes under a circle id (distinct collection names, for their TTL policies). */
export type CircleBox = 'hearthDocs' | 'hearthInbox' | 'hearthKeys' | 'hearthPair';

/** How long each kind of mailbox document lives before the TTL policy deletes it. */
export const BOX_TTL_HOURS: Readonly<Record<CircleBox, number>> = {
  hearthDocs: 30 * 24,
  hearthInbox: 24,
  hearthKeys: 30 * 24,
  hearthPair: 1,
};

/** Ciphertext limit (the security rules enforce the same). */
export const MAX_CT_BYTES = 65_536;

// ---------- associated data: binds each ciphertext to where it is stored ----------

export const docAad = (circle: string, docId: string, epoch: number): string =>
  `hearth-doc:${circle}:${docId}:${epoch}`;
export const inboxAad = (circle: string, docId: string): string =>
  `hearth-inbox:${circle}:${docId}`;
export const keysAad = (circle: string, docId: string): string => `hearth-keys:${circle}:${docId}`;
export const pairAad = (pairId: string, slot: PairSlot): string => `hearth-pair:${pairId}:${slot}`;
/** HMAC label of a member's document of one kind: the id itself reveals neither. */
export const docLabel = (kind: DocKind, deviceId: string): string =>
  `hearth-doc-id:${kind}:${deviceId}`;
/** Text hashed into a key id (opaque recipient id `rk`). */
export const keyIdMaterial = (pub: string): string => `hearth-kid:${pub}`;
/** HKDF info for a box sealed to one recipient (ECDH P-256 + HKDF-SHA256 + AES-256-GCM). */
export const BOX_INFO = 'hearth-box-v1';

// ---------- roles ----------

export type CircleRole = 'owner' | 'caregiver' | 'viewer';

export type DocKind =
  | 'members'
  | 'circle'
  | 'caps'
  | 'alerts'
  | 'facts'
  | 'results'
  | 'screening'
  | 'pulse';

export const DOC_KINDS: readonly DocKind[] = [
  'members',
  'circle',
  'caps',
  'alerts',
  'facts',
  'results',
  'screening',
  'pulse',
];

/** Kinds sealed with the alert key (every member); the rest use the full key (no viewers). */
const ALERT_KEY_KINDS: ReadonlySet<DocKind> = new Set(['members', 'circle', 'caps', 'alerts']);
export const sealedWithAlertKey = (kind: DocKind): boolean => ALERT_KEY_KINDS.has(kind);

/** What a role can read: viewers see alerts only (plus who is in the circle and its hosts). */
export const canRead = (role: CircleRole, kind: DocKind): boolean =>
  role !== 'viewer' || sealedWithAlertKey(kind);

/** Whose documents of a kind a reader trusts. Caregivers see and edit; viewers only lend a model. */
export function canWrite(role: CircleRole, kind: DocKind): boolean {
  if (role === 'owner') return true;
  if (kind === 'caps') return true;
  if (role === 'caregiver') return kind === 'facts' || kind === 'alerts';
  return false;
}

// ---------- alerts: message keys only, so the lock screen stays generic ----------

/** The only alert messages a circle can carry; the text itself is in each app's catalog. */
export const ALERT_MESSAGE_KEYS = ['hearth.alertMsg.redFlag', 'hearth.alertMsg.test'] as const;
export type AlertMessageKey = (typeof ALERT_MESSAGE_KEYS)[number];
export const ALERT_KINDS = ['RED_FLAG', 'TEST'] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export interface CircleAlert {
  readonly kind: AlertKind;
  readonly key: AlertMessageKey;
  /** Short placeholders only (e.g. {name}); never free medical text. */
  readonly params: Readonly<Record<string, string>>;
  readonly at: string;
}

const PARAM_KEY = /^[a-z]{1,16}$/;
export const MAX_ALERT_PARAM = 40;

export function parseAlert(raw: unknown): CircleAlert | null {
  if (!isObject(raw) || !onlyKeys(raw, ['kind', 'key', 'params', 'at'])) return null;
  const { kind, key, params, at } = raw;
  if (!ALERT_KINDS.includes(kind as AlertKind)) return null;
  if (!ALERT_MESSAGE_KEYS.includes(key as AlertMessageKey)) return null;
  if (!isLwwTime(at) || !isObject(params)) return null;
  const p: Record<string, string> = {};
  const entries = Object.entries(params);
  if (entries.length > 4) return null;
  for (const [k, v] of entries) {
    if (!PARAM_KEY.test(k) || typeof v !== 'string' || v.length > MAX_ALERT_PARAM) return null;
    p[k] = v;
  }
  return { kind: kind as AlertKind, key: key as AlertMessageKey, params: p, at };
}

// ---------- shared documents ----------

export interface MemberInfo {
  readonly name: string;
  readonly role: CircleRole;
  /** ECDH P-256 public key: what boxes to this device are sealed to. */
  readonly pub: string;
  /** ECDSA P-256 public key: what this device's documents are signed with. */
  readonly sig: string;
}

export interface CapsInfo {
  readonly name: string;
  readonly pub: string;
  /** This device has a ready on-device model and lends it to the circle. */
  readonly canHost: boolean;
  readonly autoServe: boolean;
}

export interface ScreeningInfo {
  readonly at: string;
  readonly trials: number;
  readonly possible: number;
  readonly conversation: number;
  readonly unknown: number;
  readonly rung: 'THIS_DEVICE' | 'FAMILY_DEVICE' | 'CLOUD' | 'RULES_ONLY';
}

/**
 * One day of the patient's Daily Pulse as the circle sees it (kind `pulse`, keyed by the local
 * date): the triage level shown that day and the worst rating (1 to 4) of each symptom felt. Never
 * the patient's own words, a quote or a note.
 */
export interface PulseDay {
  readonly level?: 'RED' | 'AMBER' | 'GREEN';
  readonly worst: Readonly<Record<string, number>>;
  readonly temperatureC?: number;
}

/** How many days of Daily Pulse the patient's device shares (older days are withdrawn). */
export const PULSE_SHARE_DAYS = 14;

const PULSE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SYMPTOM_ID = /^[a-z_]{1,32}$/;

export function parsePulseDay(v: unknown): PulseDay | null {
  if (!isObject(v) || !onlyKeys(v, ['level', 'worst', 'temperatureC'])) return null;
  const { level, worst, temperatureC } = v;
  if (level !== undefined && level !== 'RED' && level !== 'AMBER' && level !== 'GREEN') return null;
  if (!isObject(worst)) return null;
  const entries = Object.entries(worst);
  if (entries.length > 20) return null;
  for (const [k, n] of entries)
    if (!SYMPTOM_ID.test(k) || !Number.isInteger(n) || (n as number) < 1 || (n as number) > 4)
      return null;
  if (
    temperatureC !== undefined &&
    (typeof temperatureC !== 'number' || temperatureC < 30 || temperatureC > 45)
  )
    return null;
  return v as unknown as PulseDay;
}

/**
 * The owner's sharing switches, in the circle document (sealed with the alert key, so every member
 * reads them): `shareRecords` covers facts, results and the screening summary, `sharePulse` the
 * Daily Pulse days. A missing field means sharing (the default); false means the owner withdrew
 * that kind, so a caregiver says so instead of showing an empty list. Alerts are never covered.
 */
export const SHARING_KEYS = ['shareRecords', 'sharePulse'] as const;
export type SharingKey = (typeof SHARING_KEYS)[number];

export interface CircleDoc {
  readonly t: 'doc';
  readonly kind: DocKind;
  readonly by: string;
  readonly fields: LwwMap<unknown>;
}

const ROLES: readonly CircleRole[] = ['owner', 'caregiver', 'viewer'];
const DEVICE_ID = /^[A-Za-z0-9_-]{11}$/;
const PUB = /^[A-Za-z0-9_-]{87}$/; // 65-byte uncompressed P-256 point, base64url
const CIRCLE_ID = /^[A-Za-z0-9_-]{22}$/;
const KEY = /^[A-Za-z0-9_-]{43}$/; // 32 bytes, base64url
const MAX_NAME = 40;
const MAX_FIELDS = 400;

export const isDeviceId = (s: unknown): s is string => typeof s === 'string' && DEVICE_ID.test(s);
export const isPublicKey = (s: unknown): s is string => typeof s === 'string' && PUB.test(s);
export const isCircleId = (s: unknown): s is string => typeof s === 'string' && CIRCLE_ID.test(s);
export const isSecret = (s: unknown): s is string => typeof s === 'string' && KEY.test(s);
const isName = (s: unknown): s is string =>
  typeof s === 'string' && s.trim().length > 0 && s.length <= MAX_NAME;

/** A plain display name: trimmed, single-spaced, at most 40 characters. */
export const cleanName = (s: string): string | null => {
  const n = s.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return n.length > 0 ? n : null;
};

function parseMember(v: unknown): MemberInfo | null {
  if (!isObject(v) || !onlyKeys(v, ['name', 'role', 'pub', 'sig'])) return null;
  return isName(v.name) &&
    ROLES.includes(v.role as CircleRole) &&
    isPublicKey(v.pub) &&
    isPublicKey(v.sig)
    ? { name: v.name, role: v.role as CircleRole, pub: v.pub, sig: v.sig }
    : null;
}

function parseCaps(v: unknown): CapsInfo | null {
  if (!isObject(v) || !onlyKeys(v, ['name', 'pub', 'canHost', 'autoServe'])) return null;
  return isName(v.name) &&
    isPublicKey(v.pub) &&
    typeof v.canHost === 'boolean' &&
    typeof v.autoServe === 'boolean'
    ? { name: v.name, pub: v.pub, canHost: v.canHost, autoServe: v.autoServe }
    : null;
}

const RUNGS = ['THIS_DEVICE', 'FAMILY_DEVICE', 'CLOUD', 'RULES_ONLY'];
const count = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 0 && (n as number) < 1e6;

function parseScreening(v: unknown): ScreeningInfo | null {
  if (!isObject(v) || !onlyKeys(v, ['at', 'trials', 'possible', 'conversation', 'unknown', 'rung']))
    return null;
  return isLwwTime(v.at) &&
    count(v.trials) &&
    count(v.possible) &&
    count(v.conversation) &&
    count(v.unknown) &&
    RUNGS.includes(v.rung as string)
    ? (v as unknown as ScreeningInfo)
    : null;
}

const GROUPS = ['POSSIBLE_MATCH', 'NEEDS_CONVERSATION', 'NOT_A_MATCH'];
const NCT = /^NCT\d{8}$/;
const FACT_ID = /^[a-z][a-z0-9_]{1,63}$/;

function parseFactValue(v: unknown): boolean {
  if (!isObject(v) || !onlyKeys(v, ['value', 'observedAt', 'complete', 'qualifier'])) return false;
  const val = v.value;
  const scalar = (x: unknown) =>
    (typeof x === 'string' && x.length <= 200) || typeof x === 'number' || typeof x === 'boolean';
  const okValue =
    scalar(val) ||
    (Array.isArray(val) &&
      val.length <= 50 &&
      val.every((x) => typeof x === 'string' && x.length <= 100));
  return (
    okValue &&
    (v.observedAt === undefined ||
      (typeof v.observedAt === 'string' && v.observedAt.length <= 10)) &&
    (v.complete === undefined || typeof v.complete === 'boolean') &&
    (v.qualifier === undefined || (typeof v.qualifier === 'string' && v.qualifier.length <= 40))
  );
}

/** Field keys and value shapes per kind. */
function validField(kind: DocKind, key: string, v: unknown): boolean {
  if (v === null) return true; // a tombstone
  switch (kind) {
    case 'members':
      return isDeviceId(key) && parseMember(v) !== null;
    case 'circle':
      return (
        (key === 'name' && isName(v)) ||
        (key === 'clinicPhone' && typeof v === 'string' && /^[+0-9 ()-]{3,24}$/.test(v)) ||
        (SHARING_KEYS.includes(key as SharingKey) && typeof v === 'boolean')
      );
    case 'caps':
      return key === 'device' && parseCaps(v) !== null;
    case 'alerts':
      return /^[A-Za-z0-9_-]{8,22}$/.test(key) && parseAlert(v) !== null;
    case 'facts':
      return FACT_ID.test(key) && parseFactValue(v);
    case 'results':
      return NCT.test(key) && GROUPS.includes(v as string);
    case 'screening':
      return key === 'last' && parseScreening(v) !== null;
    case 'pulse':
      return PULSE_DATE.test(key) && parsePulseDay(v) !== null;
  }
}

function parseField(kind: DocKind, key: string, raw: unknown): LwwField<unknown> | null {
  if (!isObject(raw) || !onlyKeys(raw, ['v', 'at', 'by'])) return null;
  if (!('v' in raw) || !isLwwTime(raw.at) || !isDeviceId(raw.by)) return null;
  return validField(kind, key, raw.v) ? { v: raw.v, at: raw.at, by: raw.by } : null;
}

/** A member's shared document. Invalid fields are dropped one by one; a bad header drops it all. */
export function parseCircleDoc(raw: unknown): CircleDoc | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'kind', 'by', 'fields'])) return null;
  if (raw.t !== 'doc' || !DOC_KINDS.includes(raw.kind as DocKind) || !isDeviceId(raw.by))
    return null;
  if (!isObject(raw.fields)) return null;
  const kind = raw.kind as DocKind;
  const fields: Record<string, LwwField<unknown>> = {};
  for (const [k, f] of Object.entries(raw.fields).slice(0, MAX_FIELDS)) {
    const parsed = parseField(kind, k, f);
    // A writer can only speak for itself.
    if (parsed && parsed.by === raw.by) fields[k] = parsed;
  }
  return { t: 'doc', kind, by: raw.by, fields };
}

export const memberOf = (v: unknown): MemberInfo | null => parseMember(v);
export const capsOf = (v: unknown): CapsInfo | null => parseCaps(v);
export const screeningOf = (v: unknown): ScreeningInfo | null => parseScreening(v);

// ---------- pairing ----------

export type PairSlot = 'offer' | 'answer' | 'welcome';

export interface PairOffer {
  readonly t: 'offer';
  readonly owner: string;
  /** The owner's long-term signing key, pinned by the joiner (and covered by the SAS). */
  readonly ownerSig: string;
  readonly ownerName: string;
  readonly role: Exclude<CircleRole, 'owner'>;
  readonly exp: string;
}
export interface PairAnswer {
  readonly t: 'answer';
  readonly pub: string;
  readonly sig: string;
  readonly name: string;
}
export interface CircleKeys {
  readonly circle: string;
  readonly epoch: number;
  readonly role: CircleRole;
  readonly alertKey: string;
  /** Owner and caregivers only. */
  readonly fullKey?: string;
  readonly owner: string;
  /** The owner's signing key, pinned at pairing: rekeys and the roster must verify against it. */
  readonly ownerSig: string;
  /** What the owner calls the circle (the patient's chosen name, e.g. "Rosa"). */
  readonly name: string;
}
export interface PairWelcome extends CircleKeys {
  readonly t: 'welcome';
}
export interface Rekey extends CircleKeys {
  readonly t: 'rekey';
  readonly from: string;
}

export function parsePairOffer(raw: unknown): PairOffer | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'v', 'owner', 'ownerSig', 'ownerName', 'role', 'exp']))
    return null;
  return raw.t === 'offer' &&
    raw.v === HEARTH_FORMAT &&
    isPublicKey(raw.owner) &&
    isPublicKey(raw.ownerSig) &&
    isName(raw.ownerName) &&
    (raw.role === 'caregiver' || raw.role === 'viewer') &&
    isLwwTime(raw.exp)
    ? {
        t: 'offer',
        owner: raw.owner,
        ownerSig: raw.ownerSig,
        ownerName: raw.ownerName,
        role: raw.role,
        exp: raw.exp,
      }
    : null;
}

export function parsePairAnswer(raw: unknown): PairAnswer | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'v', 'pub', 'sig', 'name'])) return null;
  return raw.t === 'answer' &&
    raw.v === HEARTH_FORMAT &&
    isPublicKey(raw.pub) &&
    isPublicKey(raw.sig) &&
    isName(raw.name)
    ? { t: 'answer', pub: raw.pub, sig: raw.sig, name: raw.name }
    : null;
}

function parseKeys(raw: Record<string, unknown>): CircleKeys | null {
  const { circle, epoch, role, alertKey, fullKey, owner, ownerSig, name } = raw;
  if (!isCircleId(circle) || !Number.isInteger(epoch) || (epoch as number) < 1) return null;
  if (
    !ROLES.includes(role as CircleRole) ||
    !isSecret(alertKey) ||
    !isDeviceId(owner) ||
    !isPublicKey(ownerSig) ||
    !isName(name)
  )
    return null;
  // Viewers never receive the full key; everyone else must.
  if (role === 'viewer' ? fullKey !== undefined : !isSecret(fullKey)) return null;
  return {
    circle,
    epoch: epoch as number,
    role: role as CircleRole,
    alertKey,
    ...(typeof fullKey === 'string' && { fullKey }),
    owner,
    ownerSig,
    name,
  };
}

const KEY_FIELDS = [
  't',
  'v',
  'circle',
  'epoch',
  'role',
  'alertKey',
  'fullKey',
  'owner',
  'ownerSig',
  'name',
];

export function parsePairWelcome(raw: unknown): PairWelcome | null {
  if (
    !isObject(raw) ||
    !onlyKeys(raw, KEY_FIELDS) ||
    raw.t !== 'welcome' ||
    raw.v !== HEARTH_FORMAT
  )
    return null;
  const k = parseKeys(raw);
  return k ? { t: 'welcome', ...k } : null;
}

export function parseRekey(raw: unknown): Rekey | null {
  if (
    !isObject(raw) ||
    !onlyKeys(raw, [...KEY_FIELDS, 'from']) ||
    raw.t !== 'rekey' ||
    raw.v !== HEARTH_FORMAT
  )
    return null;
  if (!isCircleId(raw.from)) return null;
  const k = parseKeys(raw);
  return k ? { t: 'rekey', from: raw.from, ...k } : null;
}

// ---------- signatures: every message inside a ciphertext is signed by its writer ----------

/**
 * The signed form (hearth-1): `{ m, s }`, where `m` is the message's exact JSON text and `s` is an
 * ECDSA P-256 / SHA-256 signature (64 bytes r‖s, base64url) over signingInput(aad, m). Signing the
 * exact text avoids canonical JSON across platforms, and the AAD binds it to its mailbox slot.
 */
export interface Signed {
  readonly m: string;
  readonly s: string;
}

const SIG = /^[A-Za-z0-9_-]{86}$/;
export const MAX_SIGNED_CHARS = 200_000;

export function parseSigned(raw: unknown): Signed | null {
  if (!isObject(raw) || !onlyKeys(raw, ['m', 's'])) return null;
  return typeof raw.m === 'string' &&
    raw.m.length <= MAX_SIGNED_CHARS &&
    typeof raw.s === 'string' &&
    SIG.test(raw.s)
    ? { m: raw.m, s: raw.s }
    : null;
}

/** The exact text a signature covers: a domain tag, the slot (AAD) and the message. */
export const signingInput = (aad: string, m: string): string => `hearth-sig-v1\n${aad}\n${m}`;

/** JSON.parse that never throws. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

// ---------- inference relay ----------

/** The host runs only the judge prompt (buildJudgePrompt's fixed first line), never anything else. */
export const JUDGE_PROMPT_PREFIX = "You check one patient's facts against clinical-trial criteria.";
export const MAX_RELAY_PROMPT_CHARS = 12_000;
export const MAX_RELAY_REPLY_CHARS = 4_000;

/**
 * The on-device audit's prompt (buildAuditPrompt's fixed first line). A host runs an audit prompt
 * only when it starts with this, as it runs a judge prompt only when it starts with its own.
 */
export const AUDIT_PROMPT_PREFIX = 'You check ONE statement about a patient against the FACTS.';
export const MAX_AUDIT_PROMPT_CHARS = 4_000;
export const MAX_AUDIT_REPLY_CHARS = 1_000;

/** One question's audit prompt, built by the requester from the same de-identified summary. */
export interface RelayAudit {
  readonly label: string;
  readonly prompt: string;
}

export interface RelayRequest {
  readonly t: 'judge-req';
  readonly id: string;
  /** Where to seal the answer: the requester's public key. */
  readonly from: string;
  readonly name: string;
  readonly prompt: string;
  /** Batch labels and their public question hashes (the demo's simulated host answers by them). */
  readonly questions: readonly { readonly label: string; readonly qhash: string }[];
  readonly at: string;
  /**
   * Optional: an audit prompt per question. The host asks again, on its own device, each question
   * its model answered definitely, and returns those second readings with the verdicts.
   */
  readonly audits?: readonly RelayAudit[];
}

export type RelayStatus = 'OK' | 'DECLINED' | 'UNAVAILABLE';

export interface RelayResponse {
  readonly t: 'judge-res';
  readonly id: string;
  readonly status: RelayStatus;
  readonly text?: string;
  /**
   * With OK only, when the request carried audits: the host's audit reply per label it audited.
   * Present means the host ran the audit; a definite verdict with no reply here fails closed.
   */
  readonly audits?: Readonly<Record<string, string>>;
}

const LABEL = /^q[1-5]$/;

const MSG_ID = /^[A-Za-z0-9_-]{22}$/;

export function parseRelayRequest(raw: unknown): RelayRequest | null {
  if (
    !isObject(raw) ||
    !onlyKeys(raw, ['t', 'v', 'id', 'from', 'name', 'prompt', 'questions', 'at', 'audits'])
  )
    return null;
  const { id, from, name, prompt, questions, at } = raw;
  if (
    raw.t !== 'judge-req' ||
    raw.v !== HEARTH_FORMAT ||
    typeof id !== 'string' ||
    !MSG_ID.test(id)
  )
    return null;
  if (!isPublicKey(from) || !isName(name) || !isLwwTime(at)) return null;
  if (
    typeof prompt !== 'string' ||
    prompt.length > MAX_RELAY_PROMPT_CHARS ||
    !prompt.startsWith(JUDGE_PROMPT_PREFIX)
  )
    return null;
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 5) return null;
  const qs: { label: string; qhash: string }[] = [];
  for (const q of questions) {
    if (!isObject(q) || !onlyKeys(q, ['label', 'qhash'])) return null;
    if (typeof q.label !== 'string' || !LABEL.test(q.label)) return null;
    if (typeof q.qhash !== 'string' || !/^[A-Za-z0-9:_-]{1,80}$/.test(q.qhash)) return null;
    qs.push({ label: q.label, qhash: q.qhash });
  }
  const req: RelayRequest = { t: 'judge-req', id, from, name, prompt, questions: qs, at };
  if (raw.audits === undefined) return req;
  const audits = parseRelayAudits(raw.audits, new Set(qs.map((q) => q.label)));
  return audits ? { ...req, audits } : null;
}

/** 1 to 5 audit prompts, one per question label at most, each a real audit prompt. */
function parseRelayAudits(raw: unknown, labels: ReadonlySet<string>): RelayAudit[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 5) return null;
  const out: RelayAudit[] = [];
  for (const a of raw) {
    if (!isObject(a) || !onlyKeys(a, ['label', 'prompt'])) return null;
    const { label, prompt } = a;
    if (typeof label !== 'string' || !labels.has(label) || out.some((x) => x.label === label))
      return null;
    if (
      typeof prompt !== 'string' ||
      prompt.length > MAX_AUDIT_PROMPT_CHARS ||
      !prompt.startsWith(AUDIT_PROMPT_PREFIX)
    )
      return null;
    out.push({ label, prompt });
  }
  return out;
}

export function parseRelayResponse(raw: unknown): RelayResponse | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'v', 'id', 'status', 'text', 'audits'])) return null;
  const { id, status, text } = raw;
  if (
    raw.t !== 'judge-res' ||
    raw.v !== HEARTH_FORMAT ||
    typeof id !== 'string' ||
    !MSG_ID.test(id)
  )
    return null;
  if (status !== 'OK' && status !== 'DECLINED' && status !== 'UNAVAILABLE') return null;
  if (status === 'OK') {
    if (typeof text !== 'string' || text.length > MAX_RELAY_REPLY_CHARS) return null;
    if (raw.audits === undefined) return { t: 'judge-res', id, status, text };
    const audits = parseAuditReplies(raw.audits);
    return audits ? { t: 'judge-res', id, status, text, audits } : null;
  }
  return text === undefined && raw.audits === undefined ? { t: 'judge-res', id, status } : null;
}

function parseAuditReplies(raw: unknown): Record<string, string> | null {
  if (!isObject(raw)) return null;
  const entries = Object.entries(raw);
  if (entries.length > 5) return null;
  const out: Record<string, string> = {};
  for (const [label, text] of entries) {
    if (!LABEL.test(label) || typeof text !== 'string' || text.length > MAX_AUDIT_REPLY_CHARS)
      return null;
    out[label] = text;
  }
  return out;
}

/**
 * The host's side of the relayed audit: the labels its own judge reply answered definitely
 * (APPLIES or DOES_NOT_APPLY). Read loosely, since the requester's fail-closed validator decides
 * what counts; a label missing here is simply not audited (and, if the requester accepts a
 * definite verdict for it, becomes Unknown there).
 */
export function relayAuditLabels(text: string): string[] {
  const t = text.trim();
  const fenced = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  const payload = parseJson(fenced ? (fenced[1] ?? '').trim() : t);
  const list = isObject(payload) ? payload.verdicts : payload;
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const it of list) {
    if (!isObject(it) || typeof it.id !== 'string' || !LABEL.test(it.id)) continue;
    if ((it.verdict === 'APPLIES' || it.verdict === 'DOES_NOT_APPLY') && !out.includes(it.id))
      out.push(it.id);
  }
  return out.sort();
}

// ---------- helpers ----------

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
const onlyKeys = (o: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(o).every((k) => allowed.includes(k));
