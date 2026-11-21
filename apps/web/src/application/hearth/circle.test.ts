// The Hearth protocol end to end, over an in-memory mailbox with the real Web Crypto adapter: two
// (or three) devices pair, sync, relay a judge batch and revoke, exactly as over Firestore.
import { describe, expect, it, vi } from 'vitest';
import { createHearthCrypto } from '../../infra/hearth/crypto';
import { createMemoryMailbox } from '../../infra/hearth/memoryMailbox';
import { createLedger } from '../../infra/ledger';
import { docAad, docLabel, type JudgeBatch, type RelayRequest } from '../../domain';
import {
  admit,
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
import { ladderJudge, packReply, pickHost } from './relay';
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
    expect(await deps.crypto.sas(invite.pairId, owner.device.pub, other.pub)).not.toBe(joining.sas);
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
      onView: (v) => (hostInfo = pickHost(v.caps, owner.deviceId, new Date())),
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
