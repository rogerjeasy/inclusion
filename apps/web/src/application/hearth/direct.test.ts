// The direct link end to end: two circle members over the in-memory mailbox (real Web Crypto),
// with a fake WebRTC network in place of RTCPeerConnection. Signals must verify against the roster,
// the fingerprint seen must be the signed one, and anything else falls back to the mailbox.
import { describe, expect, it, vi } from 'vitest';
import { createHearthCrypto } from '../../infra/hearth/crypto';
import { createMemoryMailbox } from '../../infra/hearth/memoryMailbox';
import { createLedger } from '../../infra/ledger';
import {
  DIRECT_HOST,
  HEARTH_FORMAT,
  inboxAad,
  type DirectStatus,
  type JudgeBatch,
} from '../../domain';
import type { LedgerPort } from '../patient/ports';
import {
  admit,
  announce,
  answerInvite,
  createCircle,
  readAnswer,
  readWelcome,
  startInvite,
  type CircleDeps,
  type Joining,
} from './circle';
import { DirectHub, type DirectLinkPort, type PeerHandlers, type PeerLink } from './direct';
import type { MailItem } from './ports';
import { pickHost, type HostInfo } from './relay';
import { CircleSession } from './session';
import { sealSignedTo } from './signed';
import type { HearthMembership } from './state';

// ---------- a fake WebRTC network ----------

interface FakeLink extends PeerLink {
  readonly n: number;
  readonly fp: string;
  readonly handlers: PeerHandlers;
  partner: FakeLink | null;
}

function fakeNetwork(ledger: LedgerPort, opts: { tamper?: boolean; available?: boolean } = {}) {
  const links = new Map<number, FakeLink>();
  let count = 0;
  const hex = (n: number) =>
    Array.from({ length: 32 }, (_, i) => ((n * 7 + i) % 256).toString(16).padStart(2, '0'))
      .join(':')
      .toUpperCase();
  const sdpOf = (l: FakeLink) =>
    `v=0\r\na=fingerprint:sha-256 ${l.fp.slice(8)}\r\na=x-link:${l.n}\r\n`;
  const linkOf = (sdp: string) => links.get(Number(/a=x-link:(\d+)/.exec(sdp)?.[1]));
  const opened: number[] = [];
  const port: DirectLinkPort = {
    available: opts.available !== false,
    open(handlers) {
      const n = ++count;
      opened.push(n);
      const link: FakeLink = {
        n,
        fp: `sha-256 ${hex(n)}`,
        handlers,
        partner: null,
        createOffer: async () => sdpOf(link),
        async createAnswer(offer) {
          const other = linkOf(offer);
          if (!other) throw new Error('no offer');
          link.partner = other;
          other.partner = link;
          return sdpOf(link);
        },
        async acceptAnswer() {
          queueMicrotask(() => {
            link.handlers.onOpen();
            link.partner?.handlers.onOpen();
          });
        },
        remoteFingerprint: async () =>
          opts.tamper ? `sha-256 ${hex(999)}` : (link.partner?.fp ?? null),
        async send(frame) {
          if (!link.partner) return false;
          await ledger.append({
            host: DIRECT_HOST,
            purpose: frame.purpose,
            bytesOut: frame.sealed.ct.byteLength + frame.sealed.iv.byteLength,
            bytesIn: 0,
            dataClass: 'ENCRYPTED',
            carriesPatientData: frame.carriesPatientData,
            ...(frame.rung !== undefined && { rung: frame.rung }),
          });
          const to = link.partner;
          queueMicrotask(() => to.handlers.onMessage(frame.text));
          return true;
        },
        close() {
          const p = link.partner;
          link.partner = null;
          if (p && p.partner === link) {
            p.partner = null;
            p.handlers.onClose();
          }
        },
      };
      links.set(n, link);
      return link;
    },
  };
  return { port, opened };
}

// ---------- circle setup ----------

const all = (deps: CircleDeps, id: string) =>
  new Promise<readonly MailItem[]>((resolve) => {
    const stop = deps.mailbox.watch(id, 'hearthPair', null, (items) => {
      stop();
      resolve(items);
    });
  });

async function circleOfTwo(deps: CircleDeps) {
  let owner = await announce(deps, await createCircle(deps, 'Rosa', "Rosa's phone"));
  const invite = await startInvite(deps, owner, 'caregiver');
  const joining = (await answerInvite(deps, invite.code, "Ana's laptop")) as Joining;
  const pending = await readAnswer(deps, owner, invite, await all(deps, invite.pairId));
  owner = await admit(deps, owner, invite, pending as NonNullable<typeof pending>);
  const member = (await readWelcome(
    deps,
    joining,
    await all(deps, invite.pairId),
  )) as HearthMembership;
  return { owner, member };
}

function open(
  deps: CircleDeps,
  m: HearthMembership,
  port: DirectLinkPort,
  onRequest?: (s: CircleSession, r: Parameters<NonNullable<CircleSession['serve']>>[0]) => void,
) {
  const state = {
    status: {} as Readonly<Record<string, DirectStatus>>,
    host: null as HostInfo | null,
  };
  let session: CircleSession | null = null;
  const hub = new DirectHub(deps, port, {
    membership: () => (session as CircleSession).membership,
    members: () => (session as CircleSession).current.members,
    stun: false,
    onStatus: (s) => (state.status = s),
  });
  session = new CircleSession({ ...deps, mailbox: hub.mailbox }, m, {
    onMembership: () => undefined,
    onView: (v) => {
      state.host = pickHost(v.caps, v.members, m.deviceId, new Date());
      void hub.sync();
    },
    ...(onRequest && { onRequest: (r) => onRequest(session as CircleSession, r) }),
  });
  return { session, hub, state };
}

const batch: JudgeBatch = {
  questions: [{ label: 'q1', qhash: 'sha256:aa', question: 'Adult?', facts: ['age_years'] }],
};
const prompt =
  "You check one patient's facts against clinical-trial criteria.\nFACTS\nF1 age_years=60";
const answer = '[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]';

function setup() {
  const ledger = createLedger();
  const deps: CircleDeps = {
    crypto: createHearthCrypto(),
    mailbox: createMemoryMailbox(ledger),
    now: () => new Date(),
  };
  return { deps, ledger };
}

async function relayBoth(port: DirectLinkPort, deps: CircleDeps, expectStatus: DirectStatus) {
  const { owner, member } = await circleOfTwo(deps);
  const host = open(deps, member, port, (s, r) => void s.serve(r, 'OK', async () => answer));
  await host.session.advertise(true);
  const patient = open(deps, owner, port);
  await vi.waitFor(() => expect(patient.state.host?.deviceId).toBe(member.deviceId));
  if (expectStatus === 'DIRECT') {
    await vi.waitFor(() => {
      expect(patient.state.status[member.deviceId]).toBe('DIRECT');
      expect(host.state.status[owner.deviceId]).toBe('DIRECT');
    });
  }
  const out = await patient.session.relay(patient.state.host as HostInfo, prompt, batch);
  return { owner, member, host, patient, out };
}

describe('Hearth direct link', () => {
  it('opens a link when both are online and relays over it, never through the mailbox', async () => {
    const { deps, ledger } = setup();
    const { port } = fakeNetwork(ledger);
    const r = await relayBoth(port, deps, 'DIRECT');
    expect(r.out).toEqual({ status: 'OK', text: answer });
    expect(r.patient.hub.routeTo(r.member.deviceId, 'hearthInbox')).toBe('DIRECT');
    const entries = await ledger.list();
    const requests = entries.filter((e) => e.purpose === 'HEARTH_RELAY_REQUEST');
    expect(requests).toMatchObject([
      { host: DIRECT_HOST, dataClass: 'ENCRYPTED', rung: 'FAMILY_DEVICE' },
    ]);
    expect(entries.filter((e) => e.purpose === 'HEARTH_RELAY_SERVE')).toMatchObject([
      { host: DIRECT_HOST },
    ]);
    // The signals went through the mailbox, as ciphertext that is not patient data.
    const signals = entries.filter((e) => e.purpose === 'HEARTH_DIRECT');
    expect(signals.length).toBeGreaterThanOrEqual(2);
    expect(signals.every((e) => e.dataClass === 'ENCRYPTED' && !e.carriesPatientData)).toBe(true);
    r.host.session.close();
    r.patient.session.close();
    r.host.hub.close();
    r.patient.hub.close();
  });

  it('pushes shared documents over the link as well as to the mailbox', async () => {
    const { deps, ledger } = setup();
    const { port } = fakeNetwork(ledger);
    const r = await relayBoth(port, deps, 'DIRECT');
    await r.patient.session.publish('facts', { ecog: { value: 1 } });
    await vi.waitFor(() =>
      expect(r.host.session.current.merged.facts?.ecog?.v).toEqual({ value: 1 }),
    );
    const sync = (await ledger.list()).filter((e) => e.purpose === 'HEARTH_SYNC');
    expect(sync.some((e) => e.host === DIRECT_HOST)).toBe(true);
    expect(sync.some((e) => e.host !== DIRECT_HOST)).toBe(true);
    r.patient.hub.close();
    r.host.hub.close();
  });

  it('closes a link whose certificate is not the signed one, and uses the mailbox', async () => {
    const { deps, ledger } = setup();
    const { port, opened } = fakeNetwork(ledger, { tamper: true });
    const r = await relayBoth(port, deps, 'MAILBOX');
    expect(r.out).toEqual({ status: 'OK', text: answer });
    // Both sides tried (a link was offered and answered) and both refused it.
    await vi.waitFor(() => expect(opened.length).toBeGreaterThanOrEqual(2));
    await vi.waitFor(() => {
      expect(r.patient.state.status[r.member.deviceId]).toBe('MAILBOX');
      expect(r.host.state.status[r.owner.deviceId]).toBe('MAILBOX');
    });
    const requests = (await ledger.list()).filter((e) => e.purpose === 'HEARTH_RELAY_REQUEST');
    expect(requests.every((e) => e.host !== DIRECT_HOST)).toBe(true);
    r.patient.hub.close();
    r.host.hub.close();
  });

  it('without WebRTC, everything uses the mailbox as before', async () => {
    const { deps, ledger } = setup();
    const { port, opened } = fakeNetwork(ledger, { available: false });
    const r = await relayBoth(port, deps, 'MAILBOX');
    expect(r.out).toEqual({ status: 'OK', text: answer });
    expect(opened).toEqual([]);
    expect((await ledger.list()).some((e) => e.purpose === 'HEARTH_DIRECT')).toBe(false);
  });

  it('ignores signals from a key that is not in the verified roster', async () => {
    const { deps, ledger } = setup();
    const { port, opened } = fakeNetwork(ledger);
    const { owner } = await circleOfTwo(deps);
    // Alone in its view (the other member never opens), the owner only says hello or offers once.
    const solo = open(deps, owner, port);
    await vi.waitFor(() => expect(Object.keys(solo.state.status).length).toBe(1));
    const before = opened.length;
    const outsider = await deps.crypto.newDeviceKey();
    const id = deps.crypto.randomId();
    const offer = {
      t: 'rtc-offer',
      v: HEARTH_FORMAT,
      sid: deps.crypto.randomId(),
      from: outsider.pub,
      to: owner.deviceId,
      at: new Date().toISOString(),
      sdp: `v=0\r\na=fingerprint:sha-256 ${Array(32).fill('AB').join(':')}\r\n`,
      fp: `sha-256 ${Array(32).fill('AB').join(':')}`,
    };
    const sealed = await sealSignedTo(
      deps,
      outsider,
      owner.device.pub,
      inboxAad(owner.keys.circle, id),
      offer,
    );
    await deps.mailbox.put(owner.keys.circle, 'hearthInbox', id, sealed, {
      v: HEARTH_FORMAT,
      rk: await deps.crypto.keyId(owner.device.pub),
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(opened.length).toBe(before);
    solo.hub.close();
    solo.session.close();
  });
});
