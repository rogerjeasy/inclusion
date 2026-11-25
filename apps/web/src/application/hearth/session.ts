// One open circle on this device: it watches the circle's mailboxes, keeps the merged view, applies
// key rotations, answers relay requests (when hosting) and resolves relay answers. Not React:
// HearthProvider and the demo's simulated laptop both drive one.
import type { DocKind, JudgeBatch, RelayAudit, RelayRequest, RelayStatus } from '../../domain';
import {
  applyRekey,
  EMPTY_VIEW,
  publish,
  readView,
  resumeUploads,
  revoke,
  rosterListsMe,
  type CircleDeps,
  type CircleView,
} from './circle';
import type { MailItem } from './ports';
import {
  answerRelay,
  HOST_HEARTBEAT_MS,
  readInbox,
  RelayWaiters,
  sendRelay,
  type HostInfo,
  type HostAudit,
  type HostModel,
  type RelayOutcome,
} from './relay';
import { logRelay, type HearthMembership } from './state';

export interface SessionHandlers {
  /** The membership changed (persist it). */
  readonly onMembership: (m: HearthMembership) => void;
  readonly onView: (v: CircleView) => void;
  /** A relay request arrived for this device (hosting). */
  readonly onRequest?: (r: RelayRequest) => void;
  /** The session closed (the direct link hub closes with it). */
  readonly onClose?: () => void;
}

export class CircleSession {
  private m: HearthMembership;
  private view: CircleView = EMPTY_VIEW;
  private docs: readonly MailItem[] = [];
  private inbox: readonly MailItem[] = [];
  private unsubs: (() => void)[] = [];
  private readonly waiters = new RelayWaiters();
  private chain: Promise<unknown> = Promise.resolve();
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  /** Requests already handed to the host (the watcher reports the box again on every change). */
  private readonly seen = new Set<string>();

  constructor(
    private readonly deps: CircleDeps,
    membership: HearthMembership,
    private readonly handlers: SessionHandlers,
  ) {
    this.m = membership;
    this.subscribe();
  }

  get membership(): HearthMembership {
    return this.m;
  }
  get current(): CircleView {
    return this.view;
  }

  /** Serializes every change to the membership (one at a time, newest state each time). */
  private run<T>(f: () => Promise<T>): Promise<T> {
    const next = this.chain.then(f, f);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private set(m: HearthMembership) {
    const moved = m.keys.circle !== this.m.keys.circle;
    this.m = m;
    if (!this.closed) this.handlers.onMembership(m);
    if (moved) this.subscribe();
    void this.refreshView();
  }

  private subscribe() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.docs = [];
    this.inbox = [];
    if (this.closed) return;
    const { circle } = this.m.keys;
    this.unsubs.push(
      this.deps.mailbox.watch(circle, 'hearthDocs', null, (items) => {
        this.docs = items;
        void this.refreshView();
      }),
    );
    void this.deps.crypto.keyId(this.m.device.pub).then((kid) => {
      if (this.closed || circle !== this.m.keys.circle) return;
      this.unsubs.push(
        this.deps.mailbox.watch(circle, 'hearthKeys', kid, (items) => {
          if (items.length === 0) return;
          void this.run(async () => {
            const next = await applyRekey(this.deps, this.m, items);
            if (next) this.set(next);
          });
        }),
        this.deps.mailbox.watch(circle, 'hearthInbox', kid, (items) => {
          if (items.length === 0) return;
          this.inbox = items;
          void this.processInbox();
        }),
      );
    });
  }

  private async processInbox() {
    if (this.inbox.length === 0) return;
    const { requests, responses } = await readInbox(
      this.deps,
      this.m,
      this.inbox,
      this.view.members,
      this.waiters,
    );
    responses.forEach((r) => this.waiters.resolve(r));
    for (const r of requests) {
      if (this.seen.has(r.id)) continue;
      this.seen.add(r.id);
      this.handlers.onRequest?.(r);
    }
  }

  private async refreshView() {
    const circle = this.m.keys.circle;
    const v = await readView(this.deps, this.m, this.docs);
    if (this.closed || circle !== this.m.keys.circle) return;
    this.view = v;
    this.handlers.onView(v);
    // After a rotation: upload again only once the new circle's owner-signed roster lists us.
    if (this.m.awaitingRoster && rosterListsMe(this.m, v)) {
      void this.run(async () => {
        if (this.m.awaitingRoster) this.set(await resumeUploads(this.deps, this.m));
      });
    }
    void this.processInbox();
  }

  /**
   * Publishes in turn. `allowed` is checked on the membership as it is when this write's turn
   * comes, so a share queued before the patient turned sharing off never goes out after it.
   */
  publish(
    kind: DocKind,
    fields: Readonly<Record<string, unknown>>,
    allowed?: (m: HearthMembership) => boolean,
  ): Promise<void> {
    return this.run(async () => {
      if (allowed && !allowed(this.m)) return;
      this.set(await publish(this.deps, this.m, kind, fields));
    });
  }

  /** Runs an async change of the membership in turn (admitting a joiner, for example). */
  mutate(f: (m: HearthMembership) => Promise<HearthMembership>): Promise<void> {
    return this.run(async () => this.set(await f(this.m)));
  }

  update(f: (m: HearthMembership) => HearthMembership): Promise<void> {
    return this.run(async () => this.set(f(this.m)));
  }

  /** Announces (or withdraws) this device's model, and keeps the note fresh while open. */
  async advertise(canHost: boolean): Promise<void> {
    const note = () =>
      this.publish('caps', {
        device: {
          name: this.m.deviceName,
          pub: this.m.device.pub,
          canHost,
          autoServe: this.m.settings.autoServe,
        },
      });
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.heartbeat = canHost ? setInterval(() => void note(), HOST_HEARTBEAT_MS) : null;
    await note();
  }

  async relay(
    host: HostInfo,
    prompt: string,
    batch: JudgeBatch,
    audits: readonly RelayAudit[] = [],
  ): Promise<RelayOutcome> {
    const out = await sendRelay(
      this.deps,
      this.m,
      host,
      prompt,
      batch,
      this.waiters,
      undefined,
      audits,
    );
    await this.update((m) =>
      logRelay(m, {
        at: this.deps.now().toISOString(),
        dir: 'SENT',
        peer: host.name,
        questions: batch.questions.length,
        outcome: out.status,
        rung: 'FAMILY_DEVICE',
      }),
    );
    return out;
  }

  async serve(
    req: RelayRequest,
    status: RelayStatus,
    model: HostModel,
    audit?: HostAudit,
  ): Promise<RelayStatus> {
    const final = await answerRelay(this.deps, this.m, req, status, model, audit);
    await this.update((m) =>
      logRelay(m, {
        at: this.deps.now().toISOString(),
        dir: final === 'DECLINED' ? 'DECLINED' : 'SERVED',
        peer: req.name,
        questions: req.questions.length,
        outcome: final,
        rung: 'FAMILY_DEVICE',
      }),
    );
    return final;
  }

  revoke(deviceId: string): Promise<void> {
    return this.run(async () => this.set(await revoke(this.deps, this.m, deviceId, this.docs)));
  }

  close() {
    if (!this.closed) this.handlers.onClose?.();
    this.closed = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
  }
}
