// Hearth direct link (the WebRTC fast path). When two circle members are online at once, a data
// channel opens between them and sync and the relay use it instead of the mailbox.
//
// Trust is exactly the mailbox's: every signal (hello, offer, answer, bye) is an ordinary inbox
// message, signed by its writer and sealed to the recipient's roster key, and it is acted on only
// when the writer's roster signing key verifies it. The signed offer and answer carry the DTLS
// fingerprint; the SDP must state exactly that one, and once the channel opens the certificate the
// platform saw must match it too, or the link is closed. What travels on the channel are mailbox
// items as they are (still sealed and signed), so every reader checks them as before.
//
// Public STUN only, no TURN: if no direct path is found, nothing changes and the mailbox is used.
import {
  chooseRoute,
  DIRECT_BOXES,
  DIRECT_CONNECT_TIMEOUT_MS,
  DIRECT_RETRY_MS,
  directRole,
  encodeDirectFrame,
  fromBase64Url,
  HEARTH_FORMAT,
  inboxAad,
  isDirectSignal,
  parseDirectFrame,
  parseDirectSignal,
  parseJson,
  sdpFingerprint,
  signalFresh,
  toBase64Url,
  type CircleBox,
  type DirectSignal,
  type DirectSignalType,
  type DirectStatus,
  type JudgeRung,
  type MemberInfo,
  type Sealed,
} from '../../domain';
import type { LedgerPurpose } from '../patient/ports';
import type { CircleDeps } from './circle';
import type { CircleMailboxPort, MailItem, SealedBox } from './ports';
import { openSignedWith, sealSignedTo, verified } from './signed';
import { CircleSession, type SessionHandlers } from './session';
import type { HearthMembership } from './state';

// ---------- ports (infra: RTCPeerConnection on the web, a WebRTC library on Android) ----------

/** One frame to put on the wire, with what the egress module needs for its ledger entry. */
export interface DirectSend {
  readonly text: string;
  readonly sealed: SealedBox;
  readonly purpose: Extract<LedgerPurpose, `HEARTH_${string}`>;
  readonly carriesPatientData: boolean;
  readonly rung?: JudgeRung;
}

export interface PeerHandlers {
  readonly onOpen: () => void;
  readonly onClose: () => void;
  readonly onMessage: (text: string) => void;
}

export interface PeerLink {
  /** The offer SDP after ICE gathering: every candidate is inside it (no trickle). */
  createOffer(): Promise<string>;
  /** Applies a remote offer; the answer SDP after gathering. */
  createAnswer(offerSdp: string): Promise<string>;
  acceptAnswer(answerSdp: string): Promise<void>;
  /** The remote DTLS certificate's SHA-256 fingerprint as seen on the wire, when reported. */
  remoteFingerprint(): Promise<string | null>;
  /** Records the frame on the ledger, then sends it. False when the channel is not open. */
  send(frame: DirectSend): Promise<boolean>;
  close(): void;
}

export interface DirectLinkPort {
  /** False on a platform without WebRTC: the mailbox is always used. */
  readonly available: boolean;
  /** `stun`: ask the public STUN server for this device's address (false: local addresses only). */
  open(handlers: PeerHandlers, options: { readonly stun: boolean }): PeerLink;
}

// ---------- the hub ----------

export interface DirectContext {
  readonly membership: () => HearthMembership;
  /** The verified roster (the owner-signed members document). */
  readonly members: () => Readonly<Record<string, MemberInfo>>;
  readonly stun: boolean;
  readonly onStatus?: (status: Readonly<Record<string, DirectStatus>>) => void;
}

interface Peer {
  readonly deviceId: string;
  readonly pub: string;
  readonly sig: string;
  readonly rk: string;
  link: PeerLink | null;
  sid: string | null;
  /** The fingerprint from the peer's signed offer or answer. */
  remoteFp: string | null;
  status: DirectStatus;
  lastTry: number;
  /** The inbox document of our last unanswered signal (deleted before the next). */
  lastSignal: string | null;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Watcher {
  readonly circle: string;
  readonly box: CircleBox;
  readonly rk: string | null;
  emit(): void;
}

const isSignalPurpose = 'HEARTH_DIRECT' as const;

export class DirectHub {
  private readonly peers = new Map<string, Peer>();
  /** Items that arrived on a link: `${circle}/${box}` → id → item and the peer it came from. */
  private readonly overlay = new Map<
    string,
    Map<string, { readonly item: MailItem; readonly peer: string }>
  >();
  private readonly watchers = new Set<Watcher>();
  private readonly handled = new Set<string>();
  private circle: string | null = null;
  private myRk: string | null = null;
  private unwatch: (() => void) | null = null;
  private closed = false;
  private lastInbox: readonly MailItem[] = [];
  /** The mailbox the circle session uses: direct when a link is up, the base mailbox otherwise. */
  readonly mailbox: CircleMailboxPort;

  constructor(
    private readonly base: CircleDeps,
    private readonly port: DirectLinkPort,
    private readonly ctx: DirectContext,
  ) {
    this.mailbox = this.decorate(base.mailbox);
  }

  /** Per member: DIRECT, CONNECTING or MAILBOX. */
  status(): Readonly<Record<string, DirectStatus>> {
    return Object.fromEntries([...this.peers.values()].map((p) => [p.deviceId, p.status]));
  }

  /** The route an item to this member would take now. */
  routeTo(deviceId: string, box: CircleBox): 'DIRECT' | 'MAILBOX' {
    const p = this.peers.get(deviceId);
    const member = this.ctx.members()[deviceId];
    return chooseRoute({
      linkOpen: p?.status === 'DIRECT' && p.link !== null,
      fingerprintOk: p?.status === 'DIRECT',
      inRoster: member !== undefined && p !== undefined && member.pub === p.pub,
      boxAllowed: DIRECT_BOXES.includes(box),
    });
  }

  /** Call on every new verified view: links to new members, drops removed ones, follows rekeys. */
  async sync(): Promise<void> {
    if (this.closed || !this.port.available) return;
    const m = this.ctx.membership();
    if (m.keys.circle !== this.circle) await this.moveTo(m);
    const members = this.ctx.members();
    for (const [id, p] of this.peers) {
      const now = members[id];
      if (!now || now.pub !== p.pub || now.sig !== p.sig) this.drop(id);
    }
    for (const [id, info] of Object.entries(members)) {
      if (id === m.deviceId || this.peers.has(id)) continue;
      const rk = await this.base.crypto.keyId(info.pub);
      if (this.closed || this.peers.has(id)) continue;
      this.peers.set(id, {
        deviceId: id,
        pub: info.pub,
        sig: info.sig,
        rk,
        link: null,
        sid: null,
        remoteFp: null,
        status: 'MAILBOX',
        lastTry: 0,
        lastSignal: null,
        timer: null,
      });
      this.report();
      void this.reach(id).catch(() => undefined);
    }
    // Signals that came before the roster are read again now.
    await this.readSignals(this.lastInbox);
  }

  close(): void {
    this.closed = true;
    this.unwatch?.();
    this.unwatch = null;
    for (const id of [...this.peers.keys()]) this.drop(id, true);
  }

  // ---------- signalling ----------

  private async moveTo(m: HearthMembership) {
    this.unwatch?.();
    for (const id of [...this.peers.keys()]) this.drop(id);
    this.overlay.clear();
    this.circle = m.keys.circle;
    this.myRk = await this.base.crypto.keyId(m.device.pub);
    if (this.closed || this.circle !== m.keys.circle) return;
    const circle = m.keys.circle;
    this.unwatch = this.base.mailbox.watch(circle, 'hearthInbox', this.myRk, (items) => {
      if (circle !== this.circle) return;
      this.lastInbox = items;
      void this.readSignals(items);
    });
  }

  /** Hello (we answer) or a fresh offer (we offer), at most once per retry window. */
  private async reach(id: string) {
    const p = this.peers.get(id);
    const m = this.ctx.membership();
    if (!p || this.closed || p.status !== 'MAILBOX') return;
    const now = this.base.now().getTime();
    if (p.lastTry !== 0 && now - p.lastTry < DIRECT_RETRY_MS) return;
    p.lastTry = now;
    if (directRole(m.deviceId, id) === 'OFFER') await this.offer(p);
    else await this.signal(p, 'rtc-hello', this.base.crypto.randomId());
  }

  private async offer(p: Peer) {
    this.reset(p);
    const sid = this.base.crypto.randomId();
    const link = this.openLink(p, sid);
    try {
      const sdp = await link.createOffer();
      if (p.link !== link) return;
      await this.signal(p, 'rtc-offer', sid, sdp);
    } catch {
      this.fail(p, link);
    }
  }

  private async signal(p: Peer, t: DirectSignalType, sid: string, sdp?: string) {
    const m = this.ctx.membership();
    const fp = sdp === undefined ? null : sdpFingerprint(sdp);
    if (sdp !== undefined && !fp) throw new Error('fingerprint');
    const msg: Record<string, unknown> = {
      t,
      v: HEARTH_FORMAT,
      sid,
      from: m.device.pub,
      to: p.deviceId,
      at: this.base.now().toISOString(),
      ...(sdp !== undefined && fp && { sdp, fp }),
    };
    const id = this.base.crypto.randomId();
    const sealed = await sealSignedTo(this.base, m.device, p.pub, inboxAad(m.keys.circle, id), msg);
    if (p.lastSignal) void this.base.mailbox.remove(m.keys.circle, 'hearthInbox', p.lastSignal);
    p.lastSignal = id;
    await this.base.mailbox.put(m.keys.circle, 'hearthInbox', id, sealed, {
      v: HEARTH_FORMAT,
      rk: p.rk,
      purpose: isSignalPurpose,
    });
  }

  /** Signals addressed to this device, each acted on once, only when its writer's roster key verifies. */
  private async readSignals(items: readonly MailItem[]) {
    const m = this.ctx.membership();
    const members = this.ctx.members();
    for (const it of items) {
      if (this.closed || this.handled.has(it.id) || m.keys.circle !== this.circle) continue;
      const aad = inboxAad(m.keys.circle, it.id);
      const signed = await openSignedWith(this.base, m.device.priv, aad, it.box);
      if (!signed) continue;
      const raw = parseJson(signed.m);
      if (!isDirectSignal(raw)) continue; // a relay message: the session reads it
      const peek = parseDirectSignal(raw);
      const sender = peek
        ? Object.entries(members).find(([, x]) => x.pub === peek.from)
        : undefined;
      // Not yet in the verified roster: read again when it arrives (or the TTL deletes it).
      if (peek && !sender && signalFresh(peek.at, this.base.now().getTime())) continue;
      this.handled.add(it.id);
      void this.base.mailbox.remove(m.keys.circle, 'hearthInbox', it.id);
      if (!peek || !sender) continue;
      const sig = parseDirectSignal(await verified(this.base, signed, aad, sender[1].sig));
      if (!sig || sig.to !== m.deviceId || !signalFresh(sig.at, this.base.now().getTime()))
        continue;
      await this.onSignal(sender[0], sig);
    }
  }

  private async onSignal(from: string, s: DirectSignal) {
    const p = this.peers.get(from);
    const m = this.ctx.membership();
    if (!p || s.from !== p.pub) return;
    const role = directRole(m.deviceId, from);
    switch (s.t) {
      case 'rtc-hello':
        // The other device has no link: offer again, whatever we thought.
        if (role === 'OFFER') {
          p.lastTry = this.base.now().getTime();
          await this.offer(p);
        }
        return;
      case 'rtc-offer': {
        if (role !== 'ANSWER' || !s.sdp || !s.fp) return;
        this.reset(p);
        const link = this.openLink(p, s.sid);
        p.remoteFp = s.fp;
        try {
          const answer = await link.createAnswer(s.sdp);
          if (p.link !== link) return;
          await this.signal(p, 'rtc-answer', s.sid, answer);
        } catch {
          this.fail(p, link);
        }
        return;
      }
      case 'rtc-answer': {
        if (role !== 'OFFER' || !s.sdp || !s.fp || !p.link || p.sid !== s.sid) return;
        p.remoteFp = s.fp;
        const link = p.link;
        await link.acceptAnswer(s.sdp).catch(() => this.fail(p, link));
        return;
      }
      case 'rtc-bye':
        if (p.sid === s.sid) this.fail(p, p.link);
        return;
    }
  }

  // ---------- links ----------

  private openLink(p: Peer, sid: string): PeerLink {
    const link = this.port.open(
      {
        onOpen: () => void this.opened(p, link),
        onClose: () => {
          if (p.link === link) this.fail(p, link);
        },
        onMessage: (text) => {
          if (p.link === link && p.status === 'DIRECT') this.received(p, text);
        },
      },
      { stun: this.ctx.stun },
    );
    p.link = link;
    p.sid = sid;
    p.status = 'CONNECTING';
    p.timer = setTimeout(() => {
      if (p.link === link && p.status !== 'DIRECT') this.fail(p, link);
    }, DIRECT_CONNECT_TIMEOUT_MS);
    this.report();
    return link;
  }

  /** Open: the certificate on the wire must be the one in the peer's signed signal. */
  private async opened(p: Peer, link: PeerLink) {
    if (p.link !== link) return;
    const seen = await link.remoteFingerprint().catch(() => null);
    if (p.link !== link) return;
    if (!p.remoteFp || (seen !== null && seen !== p.remoteFp)) {
      this.fail(p, link);
      return;
    }
    if (p.timer) clearTimeout(p.timer);
    p.timer = null;
    p.status = 'DIRECT';
    p.lastSignal = null;
    this.report();
  }

  private received(p: Peer, text: string) {
    const f = parseDirectFrame(parseJson(text));
    if (!f || f.circle !== this.circle) return;
    // Inbox items must be addressed to this device; documents go to everyone.
    if (f.box === 'hearthInbox' && f.rk !== this.myRk) return;
    const ct = fromBase64Url(f.ct);
    const iv = fromBase64Url(f.iv);
    if (!ct || !iv) return;
    const item: MailItem = {
      id: f.id,
      box: { ct: ct as Sealed<Uint8Array>, iv },
      v: f.ev,
      ...(f.rk !== undefined && { rk: f.rk }),
      updatedAt: this.base.now().getTime(),
    };
    const key = `${f.circle}/${f.box}`;
    const map = this.overlay.get(key) ?? new Map();
    map.set(f.id, { item, peer: p.deviceId });
    this.overlay.set(key, map);
    this.notify(f.circle, f.box);
  }

  private async sendFrame(
    p: Peer,
    circle: string,
    box: CircleBox,
    id: string,
    sealed: SealedBox,
    v: number,
    rk: string | undefined,
    purpose: DirectSend['purpose'],
    rung: JudgeRung | undefined,
  ): Promise<boolean> {
    if (!p.link) return false;
    const text = encodeDirectFrame({
      t: 'frame',
      circle,
      box,
      id,
      ev: v,
      ...(rk !== undefined && { rk }),
      ct: toBase64Url(sealed.ct),
      iv: toBase64Url(sealed.iv),
    });
    return p.link
      .send({
        text,
        sealed,
        purpose,
        carriesPatientData: true,
        ...(rung !== undefined && { rung }),
      })
      .catch(() => false);
  }

  private reset(p: Peer) {
    if (p.timer) clearTimeout(p.timer);
    p.timer = null;
    p.link?.close();
    p.link = null;
    p.sid = null;
    p.remoteFp = null;
  }

  private fail(p: Peer, link: PeerLink | null) {
    if (link && p.link !== link) {
      link.close();
      return;
    }
    const was = p.status;
    this.reset(p);
    p.status = 'MAILBOX';
    p.lastTry = this.base.now().getTime();
    this.dropOverlay(p.deviceId);
    if (was !== 'MAILBOX') this.report();
  }

  private drop(id: string, quiet = false) {
    const p = this.peers.get(id);
    if (!p) return;
    this.reset(p);
    this.peers.delete(id);
    this.dropOverlay(id);
    if (!quiet) this.report();
  }

  /** A link is gone: what came over it is forgotten, the mailbox copy (if any) counts again. */
  private dropOverlay(peer: string) {
    for (const [key, map] of this.overlay) {
      let changed = false;
      for (const [id, x] of map)
        if (x.peer === peer) {
          map.delete(id);
          changed = true;
        }
      if (changed) {
        const [circle, box] = key.split('/') as [string, CircleBox];
        this.notify(circle, box);
      }
    }
  }

  private report() {
    if (!this.closed) this.ctx.onStatus?.(this.status());
  }

  private notify(circle: string, box: CircleBox) {
    for (const w of this.watchers) if (w.circle === circle && w.box === box) w.emit();
  }

  private overlayItems(circle: string, box: CircleBox, rk: string | null): MailItem[] {
    const map = this.overlay.get(`${circle}/${box}`);
    return map
      ? [...map.values()].map((x) => x.item).filter((i) => rk === null || i.rk === rk)
      : [];
  }

  // ---------- the mailbox the session uses ----------

  private decorate(base: CircleMailboxPort): CircleMailboxPort {
    return {
      host: base.host,
      put: async (circle, box, id, sealed, options) => {
        const purpose =
          options.purpose ?? (box === 'hearthInbox' ? 'HEARTH_RELAY_REQUEST' : 'HEARTH_SYNC');
        const linked = [...this.peers.values()].filter(
          (p) => circle === this.circle && this.routeTo(p.deviceId, box) === 'DIRECT',
        );
        if (box === 'hearthInbox' && options.rk !== undefined) {
          // Addressed to one device: direct only, when that device is linked.
          const p = linked.find((x) => x.rk === options.rk);
          if (
            p &&
            (await this.sendFrame(
              p,
              circle,
              box,
              id,
              sealed,
              options.v,
              options.rk,
              purpose,
              options.rung,
            ))
          )
            return;
          return base.put(circle, box, id, sealed, options);
        }
        // Shared documents: the mailbox keeps the copy for members who are offline; linked
        // members get it at once.
        await base.put(circle, box, id, sealed, options);
        if (box === 'hearthDocs')
          for (const p of linked)
            void this.sendFrame(
              p,
              circle,
              box,
              id,
              sealed,
              options.v,
              undefined,
              purpose,
              options.rung,
            );
      },
      get: (circle, box, id) => base.get(circle, box, id),
      remove: async (circle, box, id) => {
        const map = this.overlay.get(`${circle}/${box}`);
        if (map?.delete(id)) {
          this.notify(circle, box);
          return;
        }
        await base.remove(circle, box, id);
      },
      watch: (circle, box, rk, onItems) => {
        let baseItems: readonly MailItem[] = [];
        const w: Watcher = {
          circle,
          box,
          rk,
          emit: () => {
            const direct = this.overlayItems(circle, box, rk);
            const ids = new Set(direct.map((i) => i.id));
            onItems([...baseItems.filter((i) => !ids.has(i.id)), ...direct]);
          },
        };
        this.watchers.add(w);
        const stop = base.watch(circle, box, rk, (items) => {
          baseItems = items;
          w.emit();
        });
        return () => {
          stop();
          this.watchers.delete(w);
        };
      },
    };
  }
}

/**
 * A circle session with the direct link, when the platform has WebRTC: the session's mailbox goes
 * direct to linked members, the hub follows every verified view, and both close together.
 */
export function openCircleSession(
  deps: CircleDeps,
  membership: HearthMembership,
  handlers: SessionHandlers,
  direct?: {
    readonly port: DirectLinkPort | undefined;
    readonly stun: boolean;
    readonly onStatus?: (s: Readonly<Record<string, DirectStatus>>) => void;
  },
): CircleSession {
  if (!direct?.port?.available) return new CircleSession(deps, membership, handlers);
  const ref: { session: CircleSession | null } = { session: null };
  const hub = new DirectHub(deps, direct.port, {
    membership: () => ref.session?.membership ?? membership,
    members: () => ref.session?.current.members ?? {},
    stun: direct.stun,
    ...(direct.onStatus && { onStatus: direct.onStatus }),
  });
  ref.session = new CircleSession({ ...deps, mailbox: hub.mailbox }, membership, {
    ...handlers,
    onView: (v) => {
      handlers.onView(v);
      void hub.sync().catch(() => undefined);
    },
    onClose: () => {
      hub.close();
      handlers.onClose?.();
    },
  });
  return ref.session;
}
