// The patient's sharing switches, over the real circle protocol: off withdraws what was shared and
// says so in the circle document; alerts are never covered; back on, nothing is left to undo.
import { describe, expect, it } from 'vitest';
import { createHearthCrypto } from '../../infra/hearth/crypto';
import { createMemoryMailbox } from '../../infra/hearth/memoryMailbox';
import { createLedger } from '../../infra/ledger';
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
import { circleSharing, sharingWrites } from './sharing';
import { parseHearth, type HearthMembership } from './state';

const all = (deps: CircleDeps, circle: string, box: 'hearthDocs' | 'hearthPair') =>
  new Promise<readonly MailItem[]>((resolve) => {
    const stop = deps.mailbox.watch(circle, box, null, (items) => {
      stop();
      resolve(items);
    });
  });

async function circleWithCaregiver() {
  const deps: CircleDeps = {
    crypto: createHearthCrypto(),
    mailbox: createMemoryMailbox(createLedger()),
    now: () => new Date(),
  };
  const owner = await announce(deps, await createCircle(deps, 'Rosa', 'Phone'));
  const invite = await startInvite(deps, owner, 'caregiver');
  const joining = (await answerInvite(deps, invite.code, 'Laptop')) as Joining;
  const pending = await readAnswer(
    deps,
    owner,
    invite,
    await all(deps, invite.pairId, 'hearthPair'),
  );
  const admitted = await admit(deps, owner, invite, pending as NonNullable<typeof pending>);
  const ana = (await readWelcome(
    deps,
    joining,
    await all(deps, invite.pairId, 'hearthPair'),
  )) as HearthMembership;
  return { deps, owner: admitted, ana };
}

const apply = async (deps: CircleDeps, m: HearthMembership) => {
  let next = m;
  for (const w of sharingWrites(next)) next = await publish(deps, next, w.kind, w.fields);
  return next;
};

const off = (m: HearthMembership, patch: Partial<HearthMembership['settings']>) => ({
  ...m,
  settings: { ...m.settings, ...patch },
});

describe('Hearth sharing switches', () => {
  it('with both switches on (the default) there is nothing to publish', async () => {
    const { owner } = await circleWithCaregiver();
    expect(owner.settings).toMatchObject({ share: true, sharePulse: true });
    expect(sharingWrites(owner)).toEqual([]);
  });

  it('facts, results and the summary off: withdrawn and said, Daily Pulse and alerts stay', async () => {
    const c = await circleWithCaregiver();
    let m = c.owner;
    m = await publish(c.deps, m, 'facts', { ecog: { value: 1 }, age: { value: 60 } });
    m = await publish(c.deps, m, 'results', { NCT01234567: 'POSSIBLE_MATCH' });
    m = await publish(c.deps, m, 'screening', {
      last: {
        at: '2026-11-21T10:00:00.000Z',
        trials: 4,
        possible: 1,
        conversation: 0,
        unknown: 2,
        rung: 'THIS_DEVICE',
      },
    });
    m = await publish(c.deps, m, 'pulse', { '2026-11-20': { level: 'GREEN', worst: {} } });
    m = await publish(c.deps, m, 'alerts', {
      a1b2c3d4e5: {
        kind: 'RED_FLAG',
        key: 'hearth.alertMsg.redFlag',
        params: {},
        at: '2026-11-21T10:00:00.000Z',
      },
    });

    m = off(m, { share: false });
    expect(sharingWrites(m).map((w) => w.kind)).toEqual([
      'circle',
      'facts',
      'results',
      'screening',
    ]);
    m = await apply(c.deps, m);
    expect(sharingWrites(m)).toEqual([]);

    const view = await readView(c.deps, c.ana, await all(c.deps, m.keys.circle, 'hearthDocs'));
    expect(circleSharing(view.merged.circle)).toEqual({ records: false, pulse: true });
    expect(view.merged.facts?.ecog?.v).toBeNull();
    expect(view.merged.facts?.age?.v).toBeNull();
    expect(view.merged.results?.NCT01234567?.v).toBeNull();
    expect(view.merged.screening?.last?.v).toBeNull();
    // Not covered by this switch.
    expect(view.merged.pulse?.['2026-11-20']?.v).toEqual({ level: 'GREEN', worst: {} });
    expect(view.merged.alerts?.a1b2c3d4e5?.v).toMatchObject({ kind: 'RED_FLAG' });
  });

  it('Daily Pulse off: every shared day is withdrawn; back on, the circle hears it', async () => {
    const c = await circleWithCaregiver();
    let m = c.owner;
    m = await publish(c.deps, m, 'facts', { ecog: { value: 1 } });
    m = await publish(c.deps, m, 'pulse', {
      '2026-11-20': { level: 'AMBER', worst: { pain: 2 } },
      '2026-11-21': { worst: {} },
    });
    m = await apply(c.deps, off(m, { sharePulse: false }));
    let view = await readView(c.deps, c.ana, await all(c.deps, m.keys.circle, 'hearthDocs'));
    expect(circleSharing(view.merged.circle)).toEqual({ records: true, pulse: false });
    expect(view.merged.pulse?.['2026-11-20']?.v).toBeNull();
    expect(view.merged.pulse?.['2026-11-21']?.v).toBeNull();
    expect(view.merged.facts?.ecog?.v).toEqual({ value: 1 });

    // Back on: only the switch is published here; the usual sharing republishes the days.
    m = off(m, { sharePulse: true });
    expect(sharingWrites(m)).toEqual([{ kind: 'circle', fields: { sharePulse: true } }]);
    m = await apply(c.deps, m);
    view = await readView(c.deps, c.ana, await all(c.deps, m.keys.circle, 'hearthDocs'));
    expect(circleSharing(view.merged.circle)).toEqual({ records: true, pulse: true });
  });

  it('a share queued before the switch went off never goes out after it', async () => {
    const c = await circleWithCaregiver();
    const session = new CircleSession(c.deps, c.owner, {
      onMembership: () => undefined,
      onView: () => undefined,
    });
    const on = (m: HearthMembership) => m.settings.share;
    // In turn: the switch goes off, then the share that was already on its way comes up.
    const off = session.update((m) => ({ ...m, settings: { ...m.settings, share: false } }));
    const late = session.publish('facts', { ecog: { value: 1 } }, on);
    await Promise.all([off, late]);
    expect(session.membership.own.facts).toBeUndefined();
    const view = await readView(
      c.deps,
      c.ana,
      await all(c.deps, c.owner.keys.circle, 'hearthDocs'),
    );
    expect(view.merged.facts).toBeUndefined();
    // Back on, it goes out.
    await session.update((m) => ({ ...m, settings: { ...m.settings, share: true } }));
    await session.publish('facts', { ecog: { value: 1 } }, on);
    expect(session.membership.own.facts?.ecog?.v).toEqual({ value: 1 });
    session.close();
  });

  it('a caregiver never publishes sharing switches', async () => {
    const c = await circleWithCaregiver();
    expect(sharingWrites(off(c.ana, { share: false, sharePulse: false }))).toEqual([]);
  });

  it('a circle saved before Daily Pulse had its own switch keeps an earlier "off" (fails closed)', async () => {
    const { owner } = await circleWithCaregiver();
    const stored = (settings: Record<string, unknown>) =>
      parseHearth(JSON.parse(JSON.stringify({ v: 1, membership: { ...owner, settings } })))
        .membership?.settings;
    const old = { familyRelay: true, host: false, autoServe: false };
    expect(stored({ ...old, share: false })).toMatchObject({ share: false, sharePulse: false });
    expect(stored({ ...old, share: true })).toMatchObject({ share: true, sharePulse: true });
    expect(stored(old)).toMatchObject({ share: true, sharePulse: true });
    expect(stored({ ...old, share: false, sharePulse: true })).toMatchObject({
      share: false,
      sharePulse: true,
    });
  });

  it('a missing switch reads as on', () => {
    expect(circleSharing(undefined)).toEqual({ records: true, pulse: true });
  });
});
