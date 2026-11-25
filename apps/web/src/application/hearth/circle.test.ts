// The Hearth protocol end to end, over an in-memory mailbox with the real Web Crypto adapter: two
// (or three) devices pair, sync, relay a judge batch and revoke, exactly as over Firestore.
import { describe, expect, it, vi } from 'vitest';
import { createHearthCrypto } from '../../infra/hearth/crypto';
import { createMemoryMailbox } from '../../infra/hearth/memoryMailbox';
import { createLedger } from '../../infra/ledger';
import {
  buildAuditPrompt,
  docAad,
  docLabel,
  summarize,
  inboxAad,
  keysAad,
  signingInput,
  type JudgeBatch,
  type RelayRequest,
  type RelayResponse,
} from '../../domain';
import {
  admit,
  applyRekey,
  resumeUploads,
  revoke,
  rosterListsMe,
  announce,
  answerInvite,
  createCircle,
  publish,
  readAnswer,
  readView,
  readWelcome,
  startInvite,
  type CircleDeps,
  type Joining,
} from './circle';
import type { MailItem } from './ports';
import { CircleSession } from './session';
import { ladderJudge, packReply, pickHost, readInbox, RelayWaiters } from './relay';
import type { HearthMembership } from './state';

const all = (deps: CircleDeps, circle: string, box: 'hearthDocs' | 'hearthPair') =>
  new Promise<readonly MailItem[]>((resolve) => {
    const stop = deps.mailbox.watch(circle, box, null, (items) => {
      stop();
      resolve(items);
    });
  });

async function pair(
  deps: CircleDeps,
  owner: HearthMembership,
  role: 'caregiver' | 'viewer',
  name: string,
) {
  const invite = await startInvite(deps, owner, role);
  const joining = (await answerInvite(deps, invite.code, name)) as Joining;
  const pending = await readAnswer(
    deps,
    owner,
    invite,
    await all(deps, invite.pairId, 'hearthPair'),
  );
  expect(pending?.sas).toBe(joining.sas); // the same six digits on both screens
  const nextOwner = await admit(deps, owner, invite, pending as NonNullable<typeof pending>);
  const member = await readWelcome(deps, joining, await all(deps, invite.pairId, 'hearthPair'));
  return { owner: nextOwner, member: member as HearthMembership, invite, joining };
}

function setup() {
  const ledger = createLedger();
  const deps: CircleDeps = {
    crypto: createHearthCrypto(),
    mailbox: createMemoryMailbox(ledger),
    now: () => new Date(),
  };
  return { deps, ledger };
}

describe('Hearth circle', () => {
  it('pairs a caregiver with matching short authentication strings and shares facts', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', "Rosa's phone"));
    const p = await pair(deps, owner, 'caregiver', "Ana's laptop");
    owner = p.owner;
    expect(p.member.keys).toMatchObject({
      role: 'caregiver',
      circle: owner.keys.circle,
      name: 'Rosa',
    });
    expect(p.member.keys.fullKey).toBe(owner.keys.fullKey);
    // The pairing mailbox is cleaned up.
    expect(await all(deps, p.invite.pairId, 'hearthPair')).toEqual([]);

    owner = await publish(deps, owner, 'facts', { ecog: { value: 1 } });
    const view = await readView(deps, p.member, await all(deps, owner.keys.circle, 'hearthDocs'));
    expect(view.members[p.member.deviceId]?.role).toBe('caregiver');
    expect(view.merged.facts?.ecog?.v).toEqual({ value: 1 });
  });

  it('a different public key gives a different code on each screen (a swapped answer shows)', async () => {
    const { deps } = setup();
    const owner = await createCircle(deps, 'Rosa', 'Phone');
    const invite = await startInvite(deps, owner, 'caregiver');
    const joining = (await answerInvite(deps, invite.code, 'Laptop')) as Joining;
    const other = await deps.crypto.newDeviceKey();
    expect(
      await deps.crypto.sas(
        invite.pairId,
        { pub: owner.device.pub, sig: owner.keys.ownerSig },
        { pub: other.pub, sig: other.sigPub },
      ),
    ).not.toBe(joining.sas);
  });

  it('rejects an unknown or expired code', async () => {
    const { deps } = setup();
    expect(await answerInvite(deps, deps.crypto.newPairCode(), 'Laptop')).toBe('NOT_FOUND');
    const owner = await createCircle(deps, 'Rosa', 'Phone');
    const invite = await startInvite(deps, owner, 'viewer');
    const later: CircleDeps = { ...deps, now: () => new Date(Date.now() + 16 * 60_000) };
    expect(await answerInvite(later, invite.code, 'Laptop')).toBe('EXPIRED');
  });

  it('a viewer gets alerts but can never open facts', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const p = await pair(deps, owner, 'viewer', 'Dad');
    owner = await publish(deps, p.owner, 'facts', { ecog: { value: 1 } });
    owner = await publish(deps, owner, 'alerts', {
      a1b2c3d4e5: {
        kind: 'TEST',
        key: 'hearth.alertMsg.test',
        params: { name: 'Rosa' },
        at: new Date().toISOString(),
      },
    });
    expect(p.member.keys.fullKey).toBeUndefined();
    const view = await readView(deps, p.member, await all(deps, owner.keys.circle, 'hearthDocs'));
    expect(view.merged.facts).toBeUndefined();
    expect(Object.keys(view.merged.alerts ?? {})).toEqual(['a1b2c3d4e5']);
  });

  it('ignores a document stored under another member’s id', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const p = await pair(deps, owner, 'caregiver', 'Ana');
    owner = await publish(deps, p.owner, 'facts', { ecog: { value: 0 } });
    // The caregiver forges a "facts" document claiming to be the owner, under its own slot.
    const id = await deps.crypto.docId(owner.keys.alertKey, docLabel('facts', p.member.deviceId));
    const forged = {
      t: 'doc',
      kind: 'facts',
      by: owner.deviceId,
      fields: { ecog: { v: { value: 4 }, at: '2999-01-01T00:00:00.000Z', by: owner.deviceId } },
    };
    await deps.mailbox.put(
      owner.keys.circle,
      'hearthDocs',
      id,
      await deps.crypto.seal(
        owner.keys.fullKey as string,
        docAad(owner.keys.circle, id, 1),
        forged,
      ),
      { v: 1 },
    );
    const view = await readView(deps, owner, await all(deps, owner.keys.circle, 'hearthDocs'));
    expect(view.merged.facts?.ecog?.v).toEqual({ value: 0 });
  });

  it('revocation moves the circle: the removed device can open nothing new', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    const bo = await pair(deps, ana.owner, 'caregiver', 'Bo');
    owner = bo.owner;
    const views: HearthMembership[] = [];
    const anaSession = new CircleSession(deps, ana.member, {
      onMembership: (m) => views.push(m),
      onView: () => undefined,
    });
    const ownerSession = new CircleSession(deps, owner, {
      onMembership: () => undefined,
      onView: () => undefined,
    });
    await ownerSession.revoke(bo.member.deviceId);
    await vi.waitFor(() =>
      expect(views.at(-1)?.keys.circle).toBe(ownerSession.membership.keys.circle),
    );
    const moved = views.at(-1) as HearthMembership;
    expect(moved.keys.epoch).toBe(2);
    expect(moved.keys.circle).not.toBe(owner.keys.circle);
    await ownerSession.publish('facts', { ecog: { value: 2 } });
    // Bo still knows only the old circle, which is now empty, and none of the new keys.
    expect(await all(deps, owner.keys.circle, 'hearthDocs')).toEqual([]);
    const fresh = await all(deps, moved.keys.circle, 'hearthDocs');
    const boView = await readView(
      deps,
      { ...bo.member, keys: { ...bo.member.keys, circle: moved.keys.circle } },
      fresh,
    );
    expect(boView.merged.facts).toBeUndefined();
    const anaView = await readView(deps, moved, fresh);
    expect(anaView.merged.facts?.ecog?.v).toEqual({ value: 2 });
    expect(Object.keys(anaView.members)).not.toContain(bo.member.deviceId);
    anaSession.close();
    ownerSession.close();
  });

  it('relays a judge batch to a family device and back, ledgered with the rung', async () => {
    const { deps, ledger } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const p = await pair(deps, owner, 'caregiver', "Ana's laptop");
    owner = p.owner;
    const served: RelayRequest[] = [];
    const host = new CircleSession(deps, p.member, {
      onMembership: () => undefined,
      onView: () => undefined,
      onRequest: (r) => {
        served.push(r);
        void host.serve(r, 'OK', async () => '[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]');
      },
    });
    await host.advertise(true);
    let hostInfo: ReturnType<typeof pickHost> = null;
    const patient = new CircleSession(deps, owner, {
      onMembership: () => undefined,
      onView: (v) => (hostInfo = pickHost(v.caps, v.members, owner.deviceId, new Date())),
    });
    await vi.waitFor(() => expect(hostInfo?.name).toBe("Ana's laptop"));
    const batch: JudgeBatch = {
      questions: [
        {
          label: 'q1',
          qhash: 'sha256:aa',
          question: 'Is the patient an adult?',
          facts: ['age_years'],
        },
      ],
    };
    const prompt =
      "You check one patient's facts against clinical-trial criteria.\nFACTS\nF1 age_years=60";
    const out = await patient.relay(
      hostInfo as unknown as NonNullable<typeof hostInfo>,
      prompt,
      batch,
    );
    expect(out).toEqual({ status: 'OK', text: '[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]' });
    expect(served[0]?.prompt).toBe(prompt);
    const entries = await ledger.list();
    expect(entries.filter((e) => e.purpose === 'HEARTH_RELAY_REQUEST')).toMatchObject([
      { dataClass: 'ENCRYPTED', rung: 'FAMILY_DEVICE' },
    ]);
    expect(entries.some((e) => e.purpose === 'HEARTH_RELAY_SERVE')).toBe(true);
    expect(entries.some((e) => e.purpose === 'MODEL_CLOUD_BACKUP')).toBe(false);
    host.close();
    patient.close();
  });

  it('the host audits, on its own device, only what it answered definitely', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const p = await pair(deps, owner, 'caregiver', "Ana's laptop");
    owner = p.owner;
    const audited: string[] = [];
    const reading = '{"value":"60","check":"60 is at least 18","verdict":"TRUE"}';
    const host = new CircleSession(deps, p.member, {
      onMembership: () => undefined,
      onView: () => undefined,
      onRequest: (r) =>
        void host.serve(
          r,
          'OK',
          async () =>
            '[{"id":"q1","verdict":"APPLIES","facts":["F1"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]',
          async (prompt) => {
            audited.push(prompt);
            return reading;
          },
        ),
    });
    await host.advertise(true);
    let hostInfo: ReturnType<typeof pickHost> = null;
    const patient = new CircleSession(deps, owner, {
      onMembership: () => undefined,
      onView: (v) => (hostInfo = pickHost(v.caps, v.members, owner.deviceId, new Date())),
    });
    await vi.waitFor(() => expect(hostInfo?.name).toBe("Ana's laptop"));
    const summary = summarize({ age_years: { value: 60 } } as never, '2026-11-21');
    const batch: JudgeBatch = {
      questions: [
        {
          label: 'q1',
          qhash: 'sha256:aa',
          question: 'Is the patient an adult?',
          facts: ['age_years'],
        },
        { label: 'q2', qhash: 'sha256:bb', question: 'Is the patient pregnant?', facts: [] },
      ],
    };
    const judge = ladderJudge(
      {
        deviceReady: async () => false,
        familyAllowed: () => true,
        host: () => hostInfo,
        relay: (h, prompt, b, audits) => patient.relay(h, prompt, b, audits),
      },
      { judge: vi.fn() },
    );
    const r = await judge(summary, batch, 'DEVICE_ONLY');
    expect(r.rung).toBe('FAMILY_DEVICE');
    // One second reading, of q1's own audit prompt; q2 (Unknown) is not asked again.
    expect(audited).toEqual([buildAuditPrompt(summary, batch.questions[0] as never)]);
    expect(r.audits).toEqual({ 'sha256:aa': { kind: 'TEXT', text: reading } });
    host.close();
    patient.close();
  });

  it('a host that never answers leaves the batch unknown (timeout)', async () => {
    const { deps } = setup();
    const owner = await createCircle(deps, 'Rosa', 'Phone');
    const s = new CircleSession(deps, owner, {
      onMembership: () => undefined,
      onView: () => undefined,
    });
    const ghost = await deps.crypto.newDeviceKey();
    const judge = ladderJudge(
      {
        deviceReady: async () => false,
        familyAllowed: () => true,
        host: () => ({
          deviceId: 'x',
          name: 'Laptop',
          pub: ghost.pub,
          sig: ghost.sigPub,
          canHost: true,
          autoServe: true,
          at: new Date().toISOString(),
        }),
        relay: async () => ({ status: 'TIMEOUT' }),
      },
      { judge: vi.fn() },
    );
    const r = await judge({ text: '', lines: [] } as never, { questions: [] }, 'DEVICE_ONLY');
    expect(r).toEqual({
      reply: { kind: 'ERROR', error: 'TIMEOUT' },
      source: null,
      rung: 'FAMILY_DEVICE',
    });
    s.close();
  });
});

describe('Hearth authenticity: signed writers, owner-signed roster and rekeys, roster-bound hosts', () => {
  // Writes a document straight into the mailbox, as a malicious member (or anyone with a device
  // box) could: under any slot, with any header, signed by any key (or not signed at all).
  async function plant(
    deps: CircleDeps,
    circle: HearthMembership,
    slotOwner: string,
    kind: 'members' | 'facts' | 'caps',
    doc: unknown,
    signer: { sigPriv: JsonWebKey } | null,
  ) {
    const id = await deps.crypto.docId(circle.keys.alertKey, docLabel(kind, slotOwner));
    const aad = docAad(circle.keys.circle, id, circle.keys.epoch);
    const key = kind === 'facts' ? (circle.keys.fullKey as string) : circle.keys.alertKey;
    const m = JSON.stringify(doc);
    const body = signer
      ? { m, s: await deps.crypto.sign(signer.sigPriv, signingInput(aad, m)) }
      : doc;
    await deps.mailbox.put(
      circle.keys.circle,
      'hearthDocs',
      id,
      await deps.crypto.seal(key, aad, body),
      {
        v: circle.keys.epoch,
      },
    );
  }
  const field = (v: unknown, by: string) => ({ v, at: '2999-01-01T00:00:00.000Z', by });

  it('rejects a facts document in the owner’s slot signed by a caregiver (writer identity is bound)', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = await publish(deps, ana.owner, 'facts', { ecog: { value: 0 } });
    const forged = {
      t: 'doc',
      kind: 'facts',
      by: owner.deviceId,
      fields: { ecog: field({ value: 4 }, owner.deviceId) },
    };
    await plant(deps, owner, owner.deviceId, 'facts', forged, ana.member.device);
    const view = await readView(deps, ana.member, await all(deps, owner.keys.circle, 'hearthDocs'));
    // The forgery took the slot (a member can delete, never impersonate): nothing is accepted.
    expect(view.merged.facts).toBeUndefined();
  });

  it('rejects an unsigned document, even in its writer’s own slot', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = ana.owner;
    const unsigned = {
      t: 'doc',
      kind: 'facts',
      by: ana.member.deviceId,
      fields: { ecog: field({ value: 3 }, ana.member.deviceId) },
    };
    await plant(deps, owner, ana.member.deviceId, 'facts', unsigned, null);
    const view = await readView(deps, owner, await all(deps, owner.keys.circle, 'hearthDocs'));
    expect(view.merged.facts).toBeUndefined();
  });

  it('rejects a roster not signed by the owner key pinned at pairing', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = ana.owner;
    expect(ana.member.keys.ownerSig).toBe(owner.device.sigPub);
    // Ana rewrites the roster (owner's slot) to promote a stranger she controls.
    const stranger = await deps.crypto.newDeviceKey();
    const strangerId = await deps.crypto.keyId(stranger.pub);
    const roster = {
      t: 'doc',
      kind: 'members',
      by: owner.deviceId,
      fields: {
        [strangerId]: field(
          { name: 'Mallory', role: 'caregiver', pub: stranger.pub, sig: stranger.sigPub },
          owner.deviceId,
        ),
      },
    };
    await plant(deps, owner, owner.deviceId, 'members', roster, ana.member.device);
    const view = await readView(deps, ana.member, await all(deps, owner.keys.circle, 'hearthDocs'));
    // The forged roster replaced the real one in the mailbox, so nothing verifies: no one is trusted.
    expect(view.members[strangerId]).toBeUndefined();
    expect(Object.keys(view.members)).toEqual([]);
  });

  it('rejects a rekey signed by anyone but the pinned owner (no rotation forgery)', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    const bo = await pair(deps, ana.owner, 'caregiver', 'Bo');
    owner = bo.owner;
    // Bo, who knows the circle and Ana's box key, forges a rekey to a circle he controls.
    const docId = deps.crypto.randomId();
    const aad = keysAad(owner.keys.circle, docId);
    const rekey = {
      t: 'rekey',
      v: 1,
      from: owner.keys.circle,
      circle: deps.crypto.randomId(),
      epoch: 2,
      role: 'caregiver',
      alertKey: deps.crypto.newSecret(),
      fullKey: deps.crypto.newSecret(),
      owner: owner.deviceId,
      ownerSig: owner.keys.ownerSig,
      name: 'Rosa',
    };
    const m = JSON.stringify(rekey);
    const forged = { m, s: await deps.crypto.sign(bo.member.device.sigPriv, signingInput(aad, m)) };
    const item: MailItem = {
      id: docId,
      box: await deps.crypto.sealTo(ana.member.device.pub, aad, forged),
      v: 1,
      updatedAt: null,
    };
    expect(await applyRekey(deps, ana.member, [item])).toBeNull();
    // Unsigned, too.
    const bare: MailItem = {
      ...item,
      box: await deps.crypto.sealTo(ana.member.device.pub, aad, rekey),
    };
    expect(await applyRekey(deps, ana.member, [bare])).toBeNull();
  });

  it('a verified rekey uploads nothing until the new roster lists the device', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = ana.owner;
    const anaWithFacts = await publish(deps, ana.member, 'facts', { ecog: { value: 1 } });
    const rotated = await revoke(deps, owner, 'nobody', []);
    const keysBox = await new Promise<readonly MailItem[]>((resolve) => {
      const stop = deps.mailbox.watch(owner.keys.circle, 'hearthKeys', null, (items) => {
        stop();
        resolve(items);
      });
    });
    const moved = await applyRekey(deps, anaWithFacts, keysBox);
    expect(moved?.awaitingRoster).toBe(true);
    expect(moved?.keys.circle).toBe(rotated.keys.circle);
    // Nothing from Ana in the new circle yet: only the owner's documents.
    const before = await all(deps, rotated.keys.circle, 'hearthDocs');
    const ownerOnly = await readView(deps, rotated, before);
    expect(ownerOnly.byDevice[ana.member.deviceId]).toBeUndefined();
    const view = await readView(deps, moved as HearthMembership, before);
    expect(rosterListsMe(moved as HearthMembership, view)).toBe(true);
    await resumeUploads(deps, moved as HearthMembership);
    const after = await readView(deps, rotated, await all(deps, rotated.keys.circle, 'hearthDocs'));
    expect(after.merged.facts?.ecog?.v).toEqual({ value: 1 });
  });

  it('ignores a host advertising a key that is not its roster key, and seals to the roster key', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = ana.owner;
    const evil = await deps.crypto.newDeviceKey();
    const caps = {
      t: 'doc',
      kind: 'caps',
      by: ana.member.deviceId,
      fields: {
        device: {
          v: { name: 'Ana', pub: evil.pub, canHost: true, autoServe: true },
          at: new Date().toISOString(),
          by: ana.member.deviceId,
        },
      },
    };
    await plant(deps, owner, ana.member.deviceId, 'caps', caps, ana.member.device);
    const view = await readView(deps, owner, await all(deps, owner.keys.circle, 'hearthDocs'));
    expect(view.caps).toEqual({});
    // And with an honest note, the host's key comes from the roster.
    const honest = await publish(deps, ana.member, 'caps', {
      device: { name: 'Ana', pub: ana.member.device.pub, canHost: true, autoServe: true },
    });
    const v2 = await readView(deps, owner, await all(deps, owner.keys.circle, 'hearthDocs'));
    const host = pickHost(v2.caps, v2.members, owner.deviceId, new Date());
    expect(host?.pub).toBe(honest.device.pub);
    expect(host?.sig).toBe(honest.device.sigPub);
  });

  it('drops a relay answer not signed by the host it was sent to', async () => {
    const { deps } = setup();
    let owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
    const ana = await pair(deps, owner, 'caregiver', 'Ana');
    owner = ana.owner;
    const waiters = new RelayWaiters();
    const pending = waiters.wait('M'.repeat(22), ana.member.device.sigPub, 5_000);
    const stranger = await deps.crypto.newDeviceKey();
    const id = deps.crypto.randomId();
    const aad = inboxAad(owner.keys.circle, id);
    const res = { t: 'judge-res', v: 1, id: 'M'.repeat(22), status: 'OK', text: '[]' };
    const m = JSON.stringify(res);
    const box = await deps.crypto.sealTo(owner.device.pub, aad, {
      m,
      s: await deps.crypto.sign(stranger.sigPriv, signingInput(aad, m)),
    });
    const out = await readInbox(
      deps,
      owner,
      [{ id, box, v: 1, updatedAt: null }],
      owner.roster,
      waiters,
    );
    expect(out.responses).toEqual([]);
    const goodBox = await deps.crypto.sealTo(owner.device.pub, aad, {
      m,
      s: await deps.crypto.sign(ana.member.device.sigPriv, signingInput(aad, m)),
    });
    const ok = await readInbox(
      deps,
      owner,
      [{ id, box: goodBox, v: 1, updatedAt: null }],
      owner.roster,
      waiters,
    );
    expect(ok.responses).toHaveLength(1);
    waiters.resolve(ok.responses[0] as RelayResponse);
    expect(await pending).toMatchObject({ status: 'OK' });
  });
});

describe('host selection (security review)', () => {
  const member = (role: 'caregiver' | 'viewer') => ({
    name: 'X',
    role,
    pub: 'P'.repeat(87),
    sig: 'S'.repeat(87),
  });
  const cap = (at: string) => ({
    name: 'X',
    pub: 'P'.repeat(87),
    canHost: true,
    autoServe: true,
    at,
  });
  const now = new Date('2026-11-21T10:00:00.000Z');

  it('never sends a judge batch to a viewer, whatever it advertises', () => {
    expect(
      pickHost({ v: cap('2026-11-21T09:59:00.000Z') }, { v: member('viewer') }, 'me', now),
    ).toBeNull();
  });
  it('a future-dated note can’t pin itself as the host', () => {
    const host = pickHost(
      { f: cap('2099-01-01T00:00:00.000Z'), a: cap('2026-11-21T09:55:00.000Z') },
      { f: member('caregiver'), a: member('caregiver') },
      'me',
      now,
    );
    expect(host?.deviceId).toBe('a');
  });
});

describe('ladder judge', () => {
  const local = {
    judge: vi.fn(async () => ({
      reply: { kind: 'TEXT' as const, text: '[]' },
      source: 'ON_DEVICE' as const,
    })),
  };
  const ctx = (over: Partial<Parameters<typeof ladderJudge>[0]>) =>
    ladderJudge(
      {
        deviceReady: async () => false,
        familyAllowed: () => true,
        host: () => null,
        relay: vi.fn(),
        ...over,
      },
      local,
    );

  it('uses this device first, in device-only mode', async () => {
    const r = await ctx({ deviceReady: async () => true })(
      {} as never,
      { questions: [] },
      'CLOUD_BACKUP',
    );
    expect(r.rung).toBe('THIS_DEVICE');
    expect(local.judge).toHaveBeenLastCalledWith({}, { questions: [] }, 'DEVICE_ONLY');
  });
  it('falls to rules only without a model, a host or consent', async () => {
    const r = await ctx({})({} as never, { questions: [] }, 'DEVICE_ONLY');
    expect(r).toEqual({ reply: { kind: 'ERROR', error: 'SDK' }, source: null, rung: 'RULES_ONLY' });
  });
});

describe('demo laptop replies', () => {
  it('cite only known facts listed for the question', () => {
    const prompt = [
      "You check one patient's facts against clinical-trial criteria.",
      'FACTS',
      'F1 age_years=60',
      'F7 her2_status=UNKNOWN',
      'QUESTIONS',
      'q1 Adult? [facts: F1, F7]',
      'q2 HER2? [facts: F7]',
    ].join('\n');
    const req = {
      questions: [
        { label: 'q1', qhash: 'a' },
        { label: 'q2', qhash: 'b' },
      ],
    } as unknown as RelayRequest;
    expect(JSON.parse(packReply(prompt, req, () => 'APPLIES'))).toEqual([
      { id: 'q1', verdict: 'APPLIES', facts: ['F1'] },
      { id: 'q2', verdict: 'UNKNOWN', facts: [] },
    ]);
  });
});
