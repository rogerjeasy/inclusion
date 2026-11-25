// What this device keeps about its circle (Hearth, PRV-14), in the open workspace's encrypted vault:
// its own key pair, the circle's keys, its own shared documents (so their clocks stay stable) and
// its settings. One circle per workspace, so each caregiver profile has its own (REC-14).
import {
  cleanName,
  isCircleId,
  isDeviceId,
  isLwwTime,
  isPublicKey,
  isSecret,
  memberOf,
  type CircleKeys,
  type CircleRole,
  type DocKind,
  type JudgeRung,
  type LwwMap,
  type MemberInfo,
} from '../../domain';
import type { DeviceKey } from './ports';

export const HEARTH_KEY = 'hearth';

export interface HearthSettings {
  /** Rung 2 of the ladder: send the de-identified batch to a family device (default on). */
  readonly familyRelay: boolean;
  /** Lend this device's on-device model to the circle. */
  readonly host: boolean;
  /** Answer without asking each time (otherwise a prompt asks). */
  readonly autoServe: boolean;
  /** Owner: share facts, results and screening summaries with caregivers (default on). */
  readonly share: boolean;
  /** Owner: share the last days of Daily Pulse with caregivers (default on). */
  readonly sharePulse: boolean;
  /** Demo only: this browser plays a phone without a model, so the family rung is used. */
  readonly simulateNoModel?: boolean;
  /** Hearth push: a generic notice on this device when the circle raises an alert (push.ts). */
  readonly push?: boolean;
}

export const DEFAULT_HEARTH_SETTINGS: HearthSettings = {
  familyRelay: true,
  host: false,
  autoServe: false,
  share: true,
  sharePulse: true,
};

export interface RelayLogEntry {
  readonly at: string;
  /** SENT: this device asked; SERVED / DECLINED: this device was asked. */
  readonly dir: 'SENT' | 'SERVED' | 'DECLINED';
  /** The other device's name. */
  readonly peer: string;
  readonly questions: number;
  readonly outcome: 'OK' | 'TIMEOUT' | 'DECLINED' | 'UNAVAILABLE';
  readonly rung: JudgeRung;
}

export interface HearthMembership {
  readonly v: 1;
  readonly device: DeviceKey;
  readonly deviceId: string;
  readonly deviceName: string;
  readonly keys: CircleKeys;
  /** CLOUD: Firestore mailboxes. DEMO: the simulated laptop, in this browser only. */
  readonly transport: 'CLOUD' | 'DEMO';
  /** The owner's roster (also published as the members document). */
  readonly roster: Readonly<Record<string, MemberInfo>>;
  readonly own: Partial<Record<DocKind, LwwMap<unknown>>>;
  readonly settings: HearthSettings;
  /** Alerts already notified on this device. */
  readonly seenAlerts: readonly string[];
  /** Alerts the person dismissed on this device. */
  readonly dismissedAlerts?: readonly string[];
  readonly relayLog: readonly RelayLogEntry[];
  readonly joinedAt: string;
  /** After a rekey: nothing is uploaded until an owner-signed roster in the new circle lists us. */
  readonly awaitingRoster?: boolean;
}

export interface HearthState {
  readonly v: 1;
  readonly membership: HearthMembership | null;
}

export const EMPTY_HEARTH: HearthState = { v: 1, membership: null };
export const RELAY_LOG_MAX = 50;
export const SEEN_ALERTS_MAX = 100;

const ROLES: readonly CircleRole[] = ['owner', 'caregiver', 'viewer'];
const obj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Narrows what the vault returned; anything off means "no circle" (never a half-read one). */
export function parseHearth(raw: unknown): HearthState {
  if (!obj(raw) || raw.v !== 1 || !obj(raw.membership)) return EMPTY_HEARTH;
  const m = raw.membership;
  const device = m.device;
  const keys = m.keys;
  if (!obj(device) || !isPublicKey(device.pub) || !obj(device.priv)) return EMPTY_HEARTH;
  if (!obj(keys) || !isCircleId(keys.circle) || !isSecret(keys.alertKey) || !isDeviceId(keys.owner))
    return EMPTY_HEARTH;
  if (!ROLES.includes(keys.role as CircleRole) || !Number.isInteger(keys.epoch))
    return EMPTY_HEARTH;
  if (keys.fullKey !== undefined && !isSecret(keys.fullKey)) return EMPTY_HEARTH;
  if (!isPublicKey(keys.ownerSig) || !isPublicKey(device.sigPub) || !obj(device.sigPriv))
    return EMPTY_HEARTH;
  if (!isDeviceId(m.deviceId) || typeof m.deviceName !== 'string' || typeof keys.name !== 'string')
    return EMPTY_HEARTH;
  const roster: Record<string, MemberInfo> = {};
  if (obj(m.roster)) {
    for (const [id, v] of Object.entries(m.roster)) {
      const info = memberOf(v);
      if (info && isDeviceId(id)) roster[id] = info;
    }
  }
  const s = obj(m.settings) ? m.settings : {};
  const settings: HearthSettings = {
    familyRelay:
      typeof s.familyRelay === 'boolean' ? s.familyRelay : DEFAULT_HEARTH_SETTINGS.familyRelay,
    host: s.host === true,
    autoServe: s.autoServe === true,
    share: typeof s.share === 'boolean' ? s.share : DEFAULT_HEARTH_SETTINGS.share,
    // Fails closed: a circle saved before Daily Pulse had its own switch keeps the patient's
    // single sharing choice, so an earlier "off" never turns Pulse sharing on.
    sharePulse:
      typeof s.sharePulse === 'boolean'
        ? s.sharePulse
        : typeof s.share === 'boolean'
          ? s.share
          : DEFAULT_HEARTH_SETTINGS.sharePulse,
    ...(s.simulateNoModel === true && { simulateNoModel: true }),
    ...(s.push === true && { push: true }),
  };
  return {
    v: 1,
    membership: {
      v: 1,
      device: {
        pub: device.pub,
        priv: device.priv as JsonWebKey,
        sigPub: device.sigPub,
        sigPriv: device.sigPriv as JsonWebKey,
      },
      deviceId: m.deviceId,
      deviceName: cleanName(m.deviceName) ?? 'Device',
      keys: keys as unknown as CircleKeys,
      transport: m.transport === 'DEMO' ? 'DEMO' : 'CLOUD',
      roster,
      own: obj(m.own) ? (m.own as HearthMembership['own']) : {},
      settings,
      seenAlerts: Array.isArray(m.seenAlerts)
        ? m.seenAlerts.filter((x): x is string => typeof x === 'string').slice(-SEEN_ALERTS_MAX)
        : [],
      relayLog: Array.isArray(m.relayLog)
        ? (m.relayLog.filter((e) => obj(e) && isLwwTime(e.at)) as unknown as RelayLogEntry[]).slice(
            -RELAY_LOG_MAX,
          )
        : [],
      joinedAt: typeof m.joinedAt === 'string' ? m.joinedAt : new Date(0).toISOString(),
      ...(m.awaitingRoster === true && { awaitingRoster: true }),
      ...(Array.isArray(m.dismissedAlerts) && {
        dismissedAlerts: m.dismissedAlerts
          .filter((x): x is string => typeof x === 'string')
          .slice(-SEEN_ALERTS_MAX),
      }),
    },
  };
}

export const logRelay = (m: HearthMembership, e: RelayLogEntry): HearthMembership => ({
  ...m,
  relayLog: [...m.relayLog, e].slice(-RELAY_LOG_MAX),
});
