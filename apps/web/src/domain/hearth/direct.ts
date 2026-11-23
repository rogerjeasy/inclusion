// Hearth direct link (format hearth-1): a WebRTC data channel between two circle members who are
// online at the same time, so sync and the inference relay skip the mailbox. Shared by web,
// Android and iOS and checked by packages/conformance/hearth/direct.json.
//
// - Signalling (hello, offer, answer) travels INSIDE ordinary inbox ciphertexts: signed by the
//   writer, sealed to the recipient's roster key, read only when the roster key verifies. ICE
//   candidates ride inside the signed SDP (gathered first, no trickle), so nothing travels unsigned.
// - The signed message carries the sender's DTLS fingerprint; the SDP must hold exactly that one
//   SHA-256 fingerprint, and the certificate seen on the wire must match it, or the link closes.
// - Public STUN only, no TURN relay: when no direct path exists, the mailbox is used, as before.
// - Frames on the channel are mailbox items moved as they are: the same sealed, signed boxes,
//   which every reader checks exactly as if they came from the mailbox.
import { HEARTH_FORMAT, MAX_CT_BYTES, type CircleBox } from './envelope';
import { isLwwTime } from './lww';

/** Public STUN servers (address discovery only; they never see a byte of the channel). */
export const PUBLIC_STUN_URLS: readonly string[] = ['stun:stun.l.google.com:19302'];
/** The host name the privacy ledger shows for the STUN lookup. */
export const STUN_HOST = 'stun.l.google.com';
/** The host name the privacy ledger shows for frames sent on a direct link. */
export const DIRECT_HOST = 'peer-to-peer (WebRTC)';
/** A signal older than this (or this far in the future) is stale: deleted unread. */
export const DIRECT_SIGNAL_TTL_MS = 2 * 60_000;
/** A link that is not open this long after the offer is given up (the mailbox is used). */
export const DIRECT_CONNECT_TIMEOUT_MS = 20_000;
/** Do not try the same member again sooner than this after a failure. */
export const DIRECT_RETRY_MS = 2 * 60_000;
export const MAX_SDP_CHARS = 16_000;
/** The boxes whose items may travel on a direct link (never pairing or key rotation). */
export const DIRECT_BOXES: readonly CircleBox[] = ['hearthDocs', 'hearthInbox'];

export type DirectRoute = 'DIRECT' | 'MAILBOX';
/** What the circle screen shows per member. */
export type DirectStatus = 'DIRECT' | 'CONNECTING' | 'MAILBOX';

export type DirectSignalType = 'rtc-hello' | 'rtc-offer' | 'rtc-answer' | 'rtc-bye';

export interface DirectSignal {
  readonly t: DirectSignalType;
  /** The attempt's id; an answer must name the offer it answers. */
  readonly sid: string;
  /** The sender's box key (roster `pub`): its roster signing key must verify the message. */
  readonly from: string;
  /** The recipient's device id, so a signal cannot be replayed to another member. */
  readonly to: string;
  readonly at: string;
  /** Offer and answer only: the full SDP, ICE candidates included. */
  readonly sdp?: string;
  /** Offer and answer only: the sender's DTLS certificate fingerprint ("sha-256 AB:CD:…"). */
  readonly fp?: string;
}

const SID = /^[A-Za-z0-9_-]{22}$/;
const PUB = /^[A-Za-z0-9_-]{87}$/;
const DEVICE_ID = /^[A-Za-z0-9_-]{11}$/;
const FP = /^sha-256 (?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const TYPES: readonly DirectSignalType[] = ['rtc-hello', 'rtc-offer', 'rtc-answer', 'rtc-bye'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, allowed: readonly string[]): boolean =>
  Object.keys(o).every((k) => allowed.includes(k));

/** Whether a decrypted message is a direct-link signal (the relay reader leaves those alone). */
export const isDirectSignal = (raw: unknown): boolean =>
  isObject(raw) && typeof raw.t === 'string' && raw.t.startsWith('rtc-');

/** Strict: anything unexpected is null. Offer and answer must carry an SDP whose fingerprint is `fp`. */
export function parseDirectSignal(raw: unknown): DirectSignal | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'v', 'sid', 'from', 'to', 'at', 'sdp', 'fp']))
    return null;
  const { t, sid, from, to, at, sdp, fp } = raw;
  if (!TYPES.includes(t as DirectSignalType) || raw.v !== HEARTH_FORMAT) return null;
  if (typeof sid !== 'string' || !SID.test(sid)) return null;
  if (typeof from !== 'string' || !PUB.test(from)) return null;
  if (typeof to !== 'string' || !DEVICE_ID.test(to)) return null;
  if (!isLwwTime(at)) return null;
  const type = t as DirectSignalType;
  if (type === 'rtc-offer' || type === 'rtc-answer') {
    if (typeof sdp !== 'string' || sdp.length === 0 || sdp.length > MAX_SDP_CHARS) return null;
    if (typeof fp !== 'string' || !FP.test(fp) || sdpFingerprint(sdp) !== fp) return null;
    return { t: type, sid, from, to, at, sdp, fp };
  }
  if (sdp !== undefined || fp !== undefined) return null;
  return { t: type, sid, from, to, at };
}

/** Normalizes a fingerprint to "sha-256 AB:CD:…" (algorithm lower-case, hex upper-case), or null. */
export function normalizeFingerprint(alg: string, hex: string): string | null {
  const fp = `${alg.toLowerCase()} ${hex.toUpperCase()}`;
  return FP.test(fp) ? fp : null;
}

/**
 * The SDP's DTLS fingerprint, only when it states exactly one, and it is SHA-256. Several
 * different fingerprints, another algorithm, or a malformed one: null (the link is refused).
 */
export function sdpFingerprint(sdp: string): string | null {
  const found = new Set<string>();
  for (const line of sdp.split(/\r?\n/)) {
    const m = /^a=fingerprint:(\S+) (\S+)\s*$/.exec(line);
    if (!m?.[1] || !m[2]) continue;
    const fp = normalizeFingerprint(m[1], m[2]);
    if (!fp) return null;
    found.add(fp);
  }
  return found.size === 1 ? ([...found][0] ?? null) : null;
}

/** Who offers: the member with the smaller device id (so two devices never offer at once). */
export const directRole = (self: string, peer: string): 'OFFER' | 'ANSWER' =>
  self < peer ? 'OFFER' : 'ANSWER';

/** A signal is used only while fresh (and not from the future beyond the same window). */
export function signalFresh(at: string, nowMs: number): boolean {
  const t = Date.parse(at);
  return Number.isFinite(t) && Math.abs(nowMs - t) <= DIRECT_SIGNAL_TTL_MS;
}

export interface RouteInput {
  /** The data channel to this member is open. */
  readonly linkOpen: boolean;
  /** The certificate on the wire matched the fingerprint in the member's signed signal. */
  readonly fingerprintOk: boolean;
  /** The member is in the verified roster, under the key the link was made with. */
  readonly inRoster: boolean;
  /** The item's box may travel directly. */
  readonly boxAllowed: boolean;
}

/** Direct only when every check holds; anything else uses the mailbox (fail safe, not open). */
export const chooseRoute = (i: RouteInput): DirectRoute =>
  i.linkOpen && i.fingerprintOk && i.inRoster && i.boxAllowed ? 'DIRECT' : 'MAILBOX';

// ---------- frames on the data channel ----------

/** One mailbox item, moved as it is (its ciphertext is still sealed and signed). */
export interface DirectFrame {
  readonly t: 'frame';
  readonly circle: string;
  readonly box: CircleBox;
  readonly id: string;
  /** The item's `v` (key epoch or format version). */
  readonly ev: number;
  readonly rk?: string;
  /** base64url */
  readonly ct: string;
  readonly iv: string;
}

const B64 = /^[A-Za-z0-9_-]*$/;
const CIRCLE = /^[A-Za-z0-9_-]{22}$/;
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_CT_CHARS = Math.ceil((MAX_CT_BYTES * 4) / 3);

export function parseDirectFrame(raw: unknown): DirectFrame | null {
  if (!isObject(raw) || !onlyKeys(raw, ['t', 'v', 'circle', 'box', 'id', 'ev', 'rk', 'ct', 'iv']))
    return null;
  const { circle, box, id, ev, rk, ct, iv } = raw;
  if (raw.t !== 'frame' || raw.v !== HEARTH_FORMAT) return null;
  if (typeof circle !== 'string' || !CIRCLE.test(circle)) return null;
  if (!DIRECT_BOXES.includes(box as CircleBox)) return null;
  if (typeof id !== 'string' || !DOC_ID.test(id)) return null;
  if (typeof ev !== 'number' || !Number.isInteger(ev) || ev < 1 || ev > 1_000_000) return null;
  if (rk !== undefined && (typeof rk !== 'string' || !DEVICE_ID.test(rk))) return null;
  if (typeof ct !== 'string' || !B64.test(ct) || ct.length === 0 || ct.length > MAX_CT_CHARS)
    return null;
  if (typeof iv !== 'string' || !B64.test(iv) || iv.length !== 16) return null;
  return {
    t: 'frame',
    circle,
    box: box as CircleBox,
    id,
    ev,
    ...(rk !== undefined && { rk }),
    ct,
    iv,
  };
}

export const encodeDirectFrame = (f: DirectFrame): string =>
  JSON.stringify({ ...f, v: HEARTH_FORMAT });

// ---------- base64url (pure, for frames) ----------

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1] ?? 0;
    const b2 = bytes[i + 2] ?? 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += ALPHA[(n >> 18) & 63];
    out += ALPHA[(n >> 12) & 63];
    if (i + 1 < bytes.length) out += ALPHA[(n >> 6) & 63];
    if (i + 2 < bytes.length) out += ALPHA[n & 63];
  }
  return out;
}

/** Null for anything that is not canonical base64url. */
export function fromBase64Url(s: string): Uint8Array | null {
  if (!B64.test(s) || s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let bits = 0;
  let acc = 0;
  let j = 0;
  for (const ch of s) {
    acc = (acc << 6) | ALPHA.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[j++] = (acc >> bits) & 255;
    }
  }
  // Leftover bits must be zero (canonical).
  if ((acc & ((1 << bits) - 1)) !== 0) return null;
  return out;
}
