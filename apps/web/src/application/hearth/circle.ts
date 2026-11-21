// The Hearth circle protocol (format hearth-1): create a circle, pair a device with a code and a
// short authentication string, publish and merge the shared documents, and rotate the keys (to a
// new circle id) to revoke a member. Everything crosses the network as ciphertext only.
import {
  canRead,
  canWrite,
  capsOf,
  docAad,
  docLabel,
  DOC_KINDS,
  HEARTH_FORMAT,
  keysAad,
  lwwSet,
  mergeLww,
  pairAad,
  PAIR_TTL_MINUTES,
  parseCircleDoc,
  parsePairAnswer,
  parsePairOffer,
  parsePairWelcome,
  parseRekey,
  sealedWithAlertKey,
  type CapsInfo,
  type CircleDoc,
  type CircleKeys,
  type CircleRole,
  type DocKind,
  type LwwMap,
  type MemberInfo,
  type PairOffer,
} from '../../domain';
import type { CircleMailboxPort, DeviceKey, HearthCryptoPort, MailItem } from './ports';
import { DEFAULT_HEARTH_SETTINGS, type HearthMembership } from './state';

export interface CircleDeps {
  readonly crypto: HearthCryptoPort;
  readonly mailbox: CircleMailboxPort;
  readonly now: () => Date;
}

const iso = (d: Date) => d.toISOString();

// ---------- create ----------

export async function createCircle(
  deps: CircleDeps,
  name: string,
  deviceName: string,
  transport: HearthMembership['transport'] = 'CLOUD',
): Promise<HearthMembership> {
  const device = await deps.crypto.newDeviceKey();
  const deviceId = await deps.crypto.keyId(device.pub);
  const keys: CircleKeys = {
    circle: deps.crypto.randomId(),
    epoch: 1,
    role: 'owner',
    alertKey: deps.crypto.newSecret(),
    fullKey: deps.crypto.newSecret(),
    owner: deviceId,
    name,
  };
  return {
    v: 1,
    device,
    deviceId,
    deviceName,
    keys,
    transport,
    roster: { [deviceId]: { name: deviceName, role: 'owner', pub: device.pub } },
    own: {},
    settings: DEFAULT_HEARTH_SETTINGS,
    seenAlerts: [],
    relayLog: [],
    joinedAt: iso(deps.now()),
  };
}

// ---------- shared documents ----------

const keyFor = (m: HearthMembership, kind: DocKind): string | undefined =>
  sealedWithAlertKey(kind) ? m.keys.alertKey : m.keys.fullKey;

/** Sets fields of this device's document of one kind and uploads it (sealed). */
export async function publish(
  deps: CircleDeps,
  m: HearthMembership,
  kind: DocKind,
  fields: Readonly<Record<string, unknown>>,
): Promise<HearthMembership> {
  const key = keyFor(m, kind);
  if (!key || !canWrite(m.keys.role, kind)) return m;
  const at = iso(deps.now());
  let map: LwwMap<unknown> = m.own[kind] ?? {};
  for (const [k, v] of Object.entries(fields)) map = lwwSet(map, k, v ?? null, at, m.deviceId);
  const next = { ...m, own: { ...m.own, [kind]: map } };
  await upload(deps, next, kind);
  return next;
}

/** Re-uploads this device's own document of a kind as it is (after a rekey, or a refresh). */
export async function upload(deps: CircleDeps, m: HearthMembership, kind: DocKind): Promise<void> {
  const key = keyFor(m, kind);
  const map = m.own[kind];
  if (!key || !map) return;
  const id = await deps.crypto.docId(m.keys.alertKey, docLabel(kind, m.deviceId));
  const doc: CircleDoc = { t: 'doc', kind, by: m.deviceId, fields: map };
  const sealed = await deps.crypto.seal(key, docAad(m.keys.circle, id, m.keys.epoch), doc);
  await deps.mailbox.put(m.keys.circle, 'hearthDocs', id, sealed, { v: m.keys.epoch });
}

/** What every member sees, merged from all documents this device can open and trusts. */
export interface CircleView {
  readonly members: Readonly<Record<string, MemberInfo>>;
  readonly caps: Readonly<Record<string, CapsInfo & { readonly at: string }>>;
  /** Merged per kind (LWW over every trusted member's document). */
  readonly merged: Partial<Record<DocKind, LwwMap<unknown>>>;
  /** Each member's own document per kind (for "who changed what"). */
  readonly byDevice: Readonly<Record<string, Partial<Record<DocKind, LwwMap<unknown>>>>>;
}

export const EMPTY_VIEW: CircleView = { members: {}, caps: {}, merged: {}, byDevice: {} };

/** Opens every document it can; trusts the owner's roster for who may write what. */
export async function readView(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
): Promise<CircleView> {
  const docs: CircleDoc[] = [];
  for (const it of items) {
    if (it.v !== m.keys.epoch) continue;
    const aad = docAad(m.keys.circle, it.id, it.v);
    let parsed: CircleDoc | null = null;
    let openedWithAlert = false;
    for (const [key, isAlert] of [
      [m.keys.alertKey, true],
      [m.keys.fullKey, false],
    ] as const) {
      if (!key || parsed) continue;
      try {
        parsed = parseCircleDoc(await deps.crypto.open(key, aad, it.box));
        openedWithAlert = isAlert;
      } catch {
        // Not this key (or not ours): try the next one.
      }
    }
    // A document sealed with the wrong key for its kind is not accepted (a viewer's alert key
    // must never unlock facts).
    if (!parsed || openedWithAlert !== sealedWithAlertKey(parsed.kind)) continue;
    // The id must be the one that kind and writer map to, so a member can't overwrite another's.
    if (it.id === (await deps.crypto.docId(m.keys.alertKey, docLabel(parsed.kind, parsed.by))))
      docs.push(parsed);
  }
  // The roster: the owner's members document (or ours, if we are the owner).
  const ownerDoc = docs.find((d) => d.kind === 'members' && d.by === m.keys.owner);
  const members: Record<string, MemberInfo> = {};
  const rosterSource = m.keys.role === 'owner' ? m.own.members : ownerDoc?.fields;
  for (const [id, f] of Object.entries(rosterSource ?? {})) {
    const info = f.v === null ? null : (f.v as MemberInfo);
    if (info) members[id] = info;
  }
  if (m.keys.role === 'owner')
    for (const [id, info] of Object.entries(m.roster)) members[id] = info;
  const roleOf = (id: string): CircleRole | null =>
    id === m.keys.owner ? 'owner' : (members[id]?.role ?? null);

  const byDevice: Record<string, Partial<Record<DocKind, LwwMap<unknown>>>> = {};
  for (const d of docs) {
    const role = roleOf(d.by);
    if (!role || !canWrite(role, d.kind) || !canRead(m.keys.role, d.kind)) continue;
    byDevice[d.by] = { ...byDevice[d.by], [d.kind]: d.fields };
  }
  // Our own documents count as written, even before the server echoes them.
  byDevice[m.deviceId] = { ...byDevice[m.deviceId], ...m.own };

  const merged: Partial<Record<DocKind, LwwMap<unknown>>> = {};
  for (const kind of DOC_KINDS) {
    const maps = Object.values(byDevice)
      .map((k) => k[kind])
      .filter((x): x is LwwMap<unknown> => x !== undefined);
    if (maps.length > 0) merged[kind] = mergeLww(...maps);
  }
  const caps: Record<string, CapsInfo & { at: string }> = {};
  for (const [id, kinds] of Object.entries(byDevice)) {
    const f = kinds.caps?.device;
    const info = f ? capsOf(f.v) : null;
    if (f && info && members[id]) caps[id] = { ...info, at: f.at };
  }
  return { members, caps, merged, byDevice };
}

/** The owner's first uploads: the roster and the circle's name. */
export async function announce(deps: CircleDeps, m: HearthMembership): Promise<HearthMembership> {
  const withMembers = await publish(deps, m, 'members', m.roster);
  return publish(deps, withMembers, 'circle', { name: m.keys.name });
}

// ---------- pairing: owner side ----------

export interface Invite {
  readonly code: string;
  readonly pairId: string;
  readonly key: string;
  readonly role: Exclude<CircleRole, 'owner'>;
  readonly expiresAt: string;
}

export async function startInvite(
  deps: CircleDeps,
  m: HearthMembership,
  role: Invite['role'],
): Promise<Invite> {
  const code = deps.crypto.newPairCode();
  const { pairId, key } = await deps.crypto.pairKeys(code);
  const exp = iso(new Date(deps.now().getTime() + PAIR_TTL_MINUTES * 60_000));
  const offer = {
    t: 'offer',
    v: HEARTH_FORMAT,
    owner: m.device.pub,
    ownerName: m.deviceName,
    role,
    exp,
  };
  const sealed = await deps.crypto.seal(key, pairAad(pairId, 'offer'), offer);
  await deps.mailbox.put(pairId, 'hearthPair', 'offer', sealed, { v: HEARTH_FORMAT });
  return { code, pairId, key, role, expiresAt: exp };
}

export interface PendingJoiner {
  readonly pub: string;
  readonly name: string;
  readonly sas: string;
}

/** Reads the joiner's answer, if it has arrived. */
export async function readAnswer(
  deps: CircleDeps,
  m: HearthMembership,
  invite: Invite,
  items: readonly MailItem[],
): Promise<PendingJoiner | null> {
  const it = items.find((i) => i.id === 'answer');
  if (!it) return null;
  try {
    const a = parsePairAnswer(
      await deps.crypto.open(invite.key, pairAad(invite.pairId, 'answer'), it.box),
    );
    if (!a) return null;
    return {
      pub: a.pub,
      name: a.name,
      sas: await deps.crypto.sas(invite.pairId, m.device.pub, a.pub),
    };
  } catch {
    return null;
  }
}

/** After both people said the numbers match: welcome the joiner (keys sealed to its key). */
export async function admit(
  deps: CircleDeps,
  m: HearthMembership,
  invite: Invite,
  joiner: PendingJoiner,
): Promise<HearthMembership> {
  const id = await deps.crypto.keyId(joiner.pub);
  const welcome = {
    t: 'welcome',
    v: HEARTH_FORMAT,
    circle: m.keys.circle,
    epoch: m.keys.epoch,
    role: invite.role,
    alertKey: m.keys.alertKey,
    ...(invite.role === 'caregiver' && { fullKey: m.keys.fullKey }),
    owner: m.keys.owner,
    name: m.keys.name,
  };
  const sealed = await deps.crypto.sealTo(joiner.pub, pairAad(invite.pairId, 'welcome'), welcome);
  await deps.mailbox.put(invite.pairId, 'hearthPair', 'welcome', sealed, { v: HEARTH_FORMAT });
  const roster = { ...m.roster, [id]: { name: joiner.name, role: invite.role, pub: joiner.pub } };
  return publish(deps, { ...m, roster }, 'members', { [id]: roster[id] });
}

export async function cancelInvite(deps: CircleDeps, invite: Invite): Promise<void> {
  for (const slot of ['offer', 'answer'] as const)
    await deps.mailbox.remove(invite.pairId, 'hearthPair', slot);
}

// ---------- pairing: joiner side ----------

export interface Joining {
  readonly code: string;
  readonly pairId: string;
  readonly key: string;
  readonly offer: PairOffer;
  readonly device: DeviceKey;
  readonly deviceName: string;
  readonly sas: string;
}

export type JoinError = 'NOT_FOUND' | 'EXPIRED';

/** Reads the offer behind a code and answers it with this device's new public key. */
export async function answerInvite(
  deps: CircleDeps,
  code: string,
  deviceName: string,
): Promise<Joining | JoinError> {
  const { pairId, key } = await deps.crypto.pairKeys(code);
  const it = await deps.mailbox.get(pairId, 'hearthPair', 'offer');
  if (!it) return 'NOT_FOUND';
  let offer: PairOffer | null;
  try {
    offer = parsePairOffer(await deps.crypto.open(key, pairAad(pairId, 'offer'), it.box));
  } catch {
    offer = null;
  }
  if (!offer) return 'NOT_FOUND';
  if (offer.exp <= iso(deps.now())) return 'EXPIRED';
  const device = await deps.crypto.newDeviceKey();
  const answer = { t: 'answer', v: HEARTH_FORMAT, pub: device.pub, name: deviceName };
  const sealed = await deps.crypto.seal(key, pairAad(pairId, 'answer'), answer);
  await deps.mailbox.put(pairId, 'hearthPair', 'answer', sealed, { v: HEARTH_FORMAT });
  return {
    code,
    pairId,
    key,
    offer,
    device,
    deviceName,
    sas: await deps.crypto.sas(pairId, offer.owner, device.pub),
  };
}

/** The welcome, once the owner admitted this device. Cleans the pairing mailbox up. */
export async function readWelcome(
  deps: CircleDeps,
  joining: Joining,
  items: readonly MailItem[],
  transport: HearthMembership['transport'] = 'CLOUD',
): Promise<HearthMembership | null> {
  const it = items.find((i) => i.id === 'welcome');
  if (!it) return null;
  let w;
  try {
    w = parsePairWelcome(
      await deps.crypto.openWith(joining.device.priv, pairAad(joining.pairId, 'welcome'), it.box),
    );
  } catch {
    return null;
  }
  // The welcome must come from the device whose key was in the offer (its id is the owner id).
  if (!w || w.owner !== (await deps.crypto.keyId(joining.offer.owner))) return null;
  for (const slot of ['offer', 'answer', 'welcome'] as const)
    await deps.mailbox.remove(joining.pairId, 'hearthPair', slot);
  const { t: _t, ...keys } = w;
  void _t;
  return {
    v: 1,
    device: joining.device,
    deviceId: await deps.crypto.keyId(joining.device.pub),
    deviceName: joining.deviceName,
    keys,
    transport,
    roster: {},
    own: {},
    settings: DEFAULT_HEARTH_SETTINGS,
    seenAlerts: [],
    relayLog: [],
    joinedAt: iso(deps.now()),
  };
}

// ---------- revocation: rotate to a new circle id and new keys ----------

/**
 * Removes a member at once: new keys under a NEW circle id, sealed to each remaining member in
 * the old circle's key box. The removed device keeps nothing it can open, and loses even the
 * mailbox (the capability) it knew. The old shared documents are deleted.
 */
export async function revoke(
  deps: CircleDeps,
  m: HearthMembership,
  removed: string,
  oldItems: readonly MailItem[],
): Promise<HearthMembership> {
  if (m.keys.role !== 'owner') return m;
  const old = m.keys.circle;
  const roster = Object.fromEntries(Object.entries(m.roster).filter(([id]) => id !== removed));
  const keys: CircleKeys = {
    ...m.keys,
    circle: deps.crypto.randomId(),
    epoch: m.keys.epoch + 1,
    alertKey: deps.crypto.newSecret(),
    fullKey: deps.crypto.newSecret(),
  };
  for (const [id, info] of Object.entries(roster)) {
    if (id === m.deviceId) continue;
    const docId = deps.crypto.randomId();
    const rekey = {
      t: 'rekey',
      v: HEARTH_FORMAT,
      from: old,
      circle: keys.circle,
      epoch: keys.epoch,
      role: info.role,
      alertKey: keys.alertKey,
      ...(info.role !== 'viewer' && { fullKey: keys.fullKey }),
      owner: keys.owner,
      name: keys.name,
    };
    const sealed = await deps.crypto.sealTo(info.pub, keysAad(old, docId), rekey);
    await deps.mailbox.put(old, 'hearthKeys', docId, sealed, {
      v: HEARTH_FORMAT,
      rk: await deps.crypto.keyId(info.pub),
    });
  }
  for (const it of oldItems) await deps.mailbox.remove(old, 'hearthDocs', it.id);
  // Re-publish everything this device shares, under the new keys, with the roster minus one.
  const members = Object.fromEntries(
    Object.entries(roster).map(([id, info]) => [id, info as unknown]),
  );
  let next: HearthMembership = { ...m, keys, roster, own: { ...m.own, members: {} } };
  next = await publish(deps, next, 'members', members);
  for (const kind of DOC_KINDS) if (kind !== 'members') await upload(deps, next, kind);
  return next;
}

/** A member's side of a rotation: switches to the new circle when a rekey is for it. */
export async function applyRekey(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
): Promise<HearthMembership | null> {
  for (const it of items) {
    try {
      const r = parseRekey(
        await deps.crypto.openWith(m.device.priv, keysAad(m.keys.circle, it.id), it.box),
      );
      if (!r || r.from !== m.keys.circle || r.owner !== m.keys.owner || r.epoch <= m.keys.epoch)
        continue;
      await deps.mailbox.remove(m.keys.circle, 'hearthKeys', it.id);
      const { t: _t, from: _f, ...keys } = r;
      void _t;
      void _f;
      const next: HearthMembership = { ...m, keys };
      for (const kind of DOC_KINDS) await upload(deps, next, kind);
      return next;
    } catch {
      // Not for this device.
    }
  }
  return null;
}

/** Leaving: deletes this device's own documents. */
export async function leave(deps: CircleDeps, m: HearthMembership): Promise<void> {
  for (const kind of DOC_KINDS) {
    if (!m.own[kind]) continue;
    const id = await deps.crypto.docId(m.keys.alertKey, docLabel(kind, m.deviceId));
    await deps.mailbox.remove(m.keys.circle, 'hearthDocs', id);
  }
}
