// The Hearth circle protocol (format hearth-1): create a circle, pair a device with a code and a
// short authentication string, publish and merge the shared documents, and rotate the keys (to a
// new circle id) to revoke a member. Everything crosses the network as ciphertext only.
//
// Authenticity, not just secrecy: every message is signed by its writer (signed.ts).
//   - The owner's signing key is pinned at pairing (it travels in the offer and the SAS covers it).
//   - The roster (members document) is accepted only when the pinned owner key signed it.
//   - Every other document is accepted only when the roster key of its writer signed it.
//   - A rekey is accepted only when the pinned owner key signed it; a device re-uploads its own
//     documents into a new circle only after it sees an owner-signed roster there that lists it.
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
  memberOf,
  mergeLww,
  pairAad,
  PAIR_TTL_MINUTES,
  parseCircleDoc,
  parseJson,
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
  type Signed,
} from '../../domain';
import type { CircleMailboxPort, DeviceKey, HearthCryptoPort, MailItem } from './ports';
import { openSigned, openSignedWith, sealSigned, sealSignedTo, verified } from './signed';
import { DEFAULT_HEARTH_SETTINGS, type HearthMembership } from './state';

export interface CircleDeps {
  readonly crypto: HearthCryptoPort;
  readonly mailbox: CircleMailboxPort;
  readonly now: () => Date;
}

const iso = (d: Date) => d.toISOString();

const selfInfo = (name: string, role: CircleRole, device: DeviceKey): MemberInfo => ({
  name,
  role,
  pub: device.pub,
  sig: device.sigPub,
});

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
    ownerSig: device.sigPub,
    name,
  };
  return {
    v: 1,
    device,
    deviceId,
    deviceName,
    keys,
    transport,
    roster: { [deviceId]: selfInfo(deviceName, 'owner', device) },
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

/** Sets fields of this device's document of one kind and uploads it (signed, then sealed). */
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
  // Until the new circle's roster is verified, changes stay local (uploaded once it is).
  if (!m.awaitingRoster) await upload(deps, next, kind);
  return next;
}

/** Re-uploads this device's own document of a kind as it is (after a rekey, or a refresh). */
export async function upload(deps: CircleDeps, m: HearthMembership, kind: DocKind): Promise<void> {
  const key = keyFor(m, kind);
  const map = m.own[kind];
  if (!key || !map || !canWrite(m.keys.role, kind)) return;
  const id = await deps.crypto.docId(m.keys.alertKey, docLabel(kind, m.deviceId));
  const doc: CircleDoc = { t: 'doc', kind, by: m.deviceId, fields: map };
  const aad = docAad(m.keys.circle, id, m.keys.epoch);
  const sealed = await sealSigned(deps, m.device, key, aad, doc);
  await deps.mailbox.put(m.keys.circle, 'hearthDocs', id, sealed, { v: m.keys.epoch });
}

/** What every member sees, merged from all documents this device can open and verify. */
export interface CircleView {
  /** The owner-signed roster (for the owner: its own). */
  readonly members: Readonly<Record<string, MemberInfo>>;
  /** Hosts, accepted only when the advertised key is the roster's key for that device. */
  readonly caps: Readonly<Record<string, CapsInfo & { readonly at: string }>>;
  /** Merged per kind (LWW over every trusted member's document). */
  readonly merged: Partial<Record<DocKind, LwwMap<unknown>>>;
  /** Each member's own document per kind (for "who changed what"). */
  readonly byDevice: Readonly<Record<string, Partial<Record<DocKind, LwwMap<unknown>>>>>;
}

export const EMPTY_VIEW: CircleView = { members: {}, caps: {}, merged: {}, byDevice: {} };

interface Opened {
  readonly doc: CircleDoc;
  readonly signed: Signed;
  readonly aad: string;
}

/**
 * Opens every document it can, then trusts only what verifies: the roster against the pinned
 * owner key, every other document against its writer's roster key.
 */
export async function readView(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
): Promise<CircleView> {
  const opened: Opened[] = [];
  for (const it of items) {
    if (it.v !== m.keys.epoch) continue;
    const aad = docAad(m.keys.circle, it.id, it.v);
    for (const [key, isAlert] of [
      [m.keys.alertKey, true],
      [m.keys.fullKey, false],
    ] as const) {
      if (!key) continue;
      const signed = await openSigned(deps, key, aad, it.box);
      if (!signed) continue;
      // Peek at the header to find its writer; nothing is trusted until the signature checks.
      const doc = parseCircleDoc(parseJson(signed.m));
      // A document sealed with the wrong key for its kind is refused (a viewer's alert key must
      // never unlock facts), and its id must be the one its kind and writer map to.
      if (
        doc &&
        isAlert === sealedWithAlertKey(doc.kind) &&
        it.id === (await deps.crypto.docId(m.keys.alertKey, docLabel(doc.kind, doc.by)))
      ) {
        opened.push({ doc, signed, aad });
      }
      break;
    }
  }

  // The roster: the owner's own copy, or the members document only if the pinned owner key signed it.
  const members: Record<string, MemberInfo> = {};
  if (m.keys.role === 'owner') {
    Object.assign(members, m.roster);
  } else {
    const ownerDoc = opened.find((o) => o.doc.kind === 'members' && o.doc.by === m.keys.owner);
    const ok = ownerDoc && (await verified(deps, ownerDoc.signed, ownerDoc.aad, m.keys.ownerSig));
    const fields = ok ? parseCircleDoc(ok)?.fields : undefined;
    for (const [id, f] of Object.entries(fields ?? {})) {
      const info = memberOf(f.v);
      if (info) members[id] = info;
    }
  }
  const signerOf = (id: string): string | undefined =>
    id === m.keys.owner ? m.keys.ownerSig : members[id]?.sig;
  const roleOf = (id: string): CircleRole | null =>
    id === m.keys.owner ? 'owner' : (members[id]?.role ?? null);

  const byDevice: Record<string, Partial<Record<DocKind, LwwMap<unknown>>>> = {};
  for (const o of opened) {
    const role = roleOf(o.doc.by);
    if (!role || !canWrite(role, o.doc.kind) || !canRead(m.keys.role, o.doc.kind)) continue;
    const ok = await verified(deps, o.signed, o.aad, signerOf(o.doc.by));
    const doc = ok === undefined ? null : parseCircleDoc(ok);
    if (!doc || doc.by !== o.doc.by || doc.kind !== o.doc.kind) continue;
    byDevice[doc.by] = { ...byDevice[doc.by], [doc.kind]: doc.fields };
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
    // A host is reachable only under the key the owner put in the roster.
    if (f && info && members[id] && info.pub === members[id].pub) caps[id] = { ...info, at: f.at };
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
    ownerSig: m.keys.ownerSig,
    ownerName: m.deviceName,
    role,
    exp,
  };
  const aad = pairAad(pairId, 'offer');
  const sealed = await sealSigned(deps, m.device, key, aad, offer);
  await deps.mailbox.put(pairId, 'hearthPair', 'offer', sealed, { v: HEARTH_FORMAT });
  return { code, pairId, key, role, expiresAt: exp };
}

export interface PendingJoiner {
  readonly pub: string;
  readonly sig: string;
  readonly name: string;
  readonly sas: string;
}

/** Reads the joiner's answer, if it has arrived (self-signed: it proves the signing key). */
export async function readAnswer(
  deps: CircleDeps,
  m: HearthMembership,
  invite: Invite,
  items: readonly MailItem[],
): Promise<PendingJoiner | null> {
  const it = items.find((i) => i.id === 'answer');
  if (!it) return null;
  const aad = pairAad(invite.pairId, 'answer');
  const signed = await openSigned(deps, invite.key, aad, it.box);
  if (!signed) return null;
  const peek = parsePairAnswer(parseJson(signed.m));
  const a = peek && parsePairAnswer(await verified(deps, signed, aad, peek.sig));
  if (!a) return null;
  const sas = await deps.crypto.sas(
    invite.pairId,
    { pub: m.device.pub, sig: m.keys.ownerSig },
    { pub: a.pub, sig: a.sig },
  );
  return { pub: a.pub, sig: a.sig, name: a.name, sas };
}

/** After both people said the numbers match: welcome the joiner (signed, sealed to its key). */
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
    ownerSig: m.keys.ownerSig,
    name: m.keys.name,
  };
  const aad = pairAad(invite.pairId, 'welcome');
  const sealed = await sealSignedTo(deps, m.device, joiner.pub, aad, welcome);
  await deps.mailbox.put(invite.pairId, 'hearthPair', 'welcome', sealed, { v: HEARTH_FORMAT });
  const info: MemberInfo = {
    name: joiner.name,
    role: invite.role,
    pub: joiner.pub,
    sig: joiner.sig,
  };
  const roster = { ...m.roster, [id]: info };
  return publish(deps, { ...m, roster }, 'members', { [id]: info });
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

/** Reads the offer behind a code, pins the owner's keys, and answers with this device's keys. */
export async function answerInvite(
  deps: CircleDeps,
  code: string,
  deviceName: string,
): Promise<Joining | JoinError> {
  const { pairId, key } = await deps.crypto.pairKeys(code);
  const it = await deps.mailbox.get(pairId, 'hearthPair', 'offer');
  if (!it) return 'NOT_FOUND';
  const aad = pairAad(pairId, 'offer');
  const signed = await openSigned(deps, key, aad, it.box);
  const peek = signed ? parsePairOffer(parseJson(signed.m)) : null;
  const offer =
    signed && peek ? parsePairOffer(await verified(deps, signed, aad, peek.ownerSig)) : null;
  if (!offer) return 'NOT_FOUND';
  if (offer.exp <= iso(deps.now())) return 'EXPIRED';
  const device = await deps.crypto.newDeviceKey();
  const answer = {
    t: 'answer',
    v: HEARTH_FORMAT,
    pub: device.pub,
    sig: device.sigPub,
    name: deviceName,
  };
  const answerAad = pairAad(pairId, 'answer');
  const sealed = await sealSigned(deps, device, key, answerAad, answer);
  await deps.mailbox.put(pairId, 'hearthPair', 'answer', sealed, { v: HEARTH_FORMAT });
  const sas = await deps.crypto.sas(
    pairId,
    { pub: offer.owner, sig: offer.ownerSig },
    { pub: device.pub, sig: device.sigPub },
  );
  return { code, pairId, key, offer, device, deviceName, sas };
}

/** The welcome, once the owner admitted this device: it must verify under the pinned owner key. */
export async function readWelcome(
  deps: CircleDeps,
  joining: Joining,
  items: readonly MailItem[],
  transport: HearthMembership['transport'] = 'CLOUD',
): Promise<HearthMembership | null> {
  const it = items.find((i) => i.id === 'welcome');
  if (!it) return null;
  const aad = pairAad(joining.pairId, 'welcome');
  const signed = await openSignedWith(deps, joining.device.priv, aad, it.box);
  const w = signed
    ? parsePairWelcome(await verified(deps, signed, aad, joining.offer.ownerSig))
    : null;
  // The owner id and signing key must be those pinned from the offer.
  if (
    !w ||
    w.ownerSig !== joining.offer.ownerSig ||
    w.owner !== (await deps.crypto.keyId(joining.offer.owner))
  )
    return null;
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
 * Removes a member at once: new keys under a NEW circle id, signed by the owner and sealed to each
 * remaining member in the old circle's key box. The removed device keeps nothing it can open, and
 * loses even the mailbox (the capability) it knew. The old shared documents are deleted.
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
  // The new roster goes up first, so members find a verifiable roster when they move.
  let next: HearthMembership = { ...m, keys, roster, own: { ...m.own, members: {} } };
  next = await publish(deps, next, 'members', roster);
  for (const kind of DOC_KINDS) if (kind !== 'members') await upload(deps, next, kind);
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
      ownerSig: keys.ownerSig,
      name: keys.name,
    };
    const aad = keysAad(old, docId);
    const sealed = await sealSignedTo(deps, m.device, info.pub, aad, rekey);
    await deps.mailbox.put(old, 'hearthKeys', docId, sealed, {
      v: HEARTH_FORMAT,
      rk: await deps.crypto.keyId(info.pub),
    });
  }
  for (const it of oldItems) await deps.mailbox.remove(old, 'hearthDocs', it.id);
  return next;
}

/**
 * A member's side of a rotation: switches to the new circle only when the pinned owner key signed
 * the rekey. It uploads nothing yet (awaitingRoster): the session re-uploads this device's
 * documents once an owner-signed roster in the new circle lists this device.
 */
export async function applyRekey(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
): Promise<HearthMembership | null> {
  for (const it of items) {
    const aad = keysAad(m.keys.circle, it.id);
    const signed = await openSignedWith(deps, m.device.priv, aad, it.box);
    const r = signed ? parseRekey(await verified(deps, signed, aad, m.keys.ownerSig)) : null;
    if (
      !r ||
      r.from !== m.keys.circle ||
      r.owner !== m.keys.owner ||
      r.ownerSig !== m.keys.ownerSig ||
      r.epoch <= m.keys.epoch
    )
      continue;
    await deps.mailbox.remove(m.keys.circle, 'hearthKeys', it.id);
    const { t: _t, from: _f, ...keys } = r;
    void _t;
    void _f;
    return { ...m, keys, awaitingRoster: true };
  }
  return null;
}

/** Whether the verified roster lists this device under its own keys (safe to upload again). */
export const rosterListsMe = (m: HearthMembership, view: CircleView): boolean => {
  const me = view.members[m.deviceId];
  return me !== undefined && me.pub === m.device.pub && me.sig === m.device.sigPub;
};

/** After a verified roster lists this device: re-upload its own documents into the new circle. */
export async function resumeUploads(
  deps: CircleDeps,
  m: HearthMembership,
): Promise<HearthMembership> {
  const next: HearthMembership = { ...m, awaitingRoster: false };
  for (const kind of DOC_KINDS) await upload(deps, next, kind);
  return next;
}

/** Leaving: deletes this device's own documents. */
export async function leave(deps: CircleDeps, m: HearthMembership): Promise<void> {
  for (const kind of DOC_KINDS) {
    if (!m.own[kind]) continue;
    const id = await deps.crypto.docId(m.keys.alertKey, docLabel(kind, m.deviceId));
    await deps.mailbox.remove(m.keys.circle, 'hearthDocs', id);
  }
}
