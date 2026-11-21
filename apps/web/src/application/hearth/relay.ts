// Hearth inference relay (PRV-14): rung 2 of the privacy ladder. A device without an on-device
// model sends the SAME de-identified judge prompt it would build anyway (buildJudgePrompt),
// sealed to a family device's public key, through the circle's inbox. The host runs it with
// Firebase AI Logic ONLY_ON_DEVICE and seals the reply back. The requester runs the SAME
// fail-closed validator on it; a timeout or a refusal becomes Unknown. No cloud model is involved.
import {
  buildJudgePrompt,
  chooseRung,
  HEARTH_FORMAT,
  inboxAad,
  JUDGE_RESPONSE_SCHEMA,
  parseRelayRequest,
  parseRelayResponse,
  type CapsInfo,
  type DeidentifiedSummary,
  type JudgeBatch,
  type JudgeRung,
  type LadderChoice,
  type RelayRequest,
  type RelayResponse,
  type RelayStatus,
} from '../../domain';
import type { JudgePort, JudgeResult, PrivacyMode } from '../patient/ports';
import type { CircleDeps } from './circle';
import type { MailItem } from './ports';
import type { HearthMembership } from './state';

/** The host may need a person to tap "Answer": wait this long, then the batch stays Unknown. */
export const RELAY_TIMEOUT_MS = 90_000;
/** A host whose capability note is older than this is treated as offline. */
export const HOST_FRESH_MS = 15 * 60_000;
/** Hosts refresh their note this often while they are open. */
export const HOST_HEARTBEAT_MS = 5 * 60_000;

export type HostInfo = CapsInfo & { readonly deviceId: string; readonly at: string };

/** The freshest other member that lends a model, or null. */
export function pickHost(
  caps: Readonly<Record<string, CapsInfo & { readonly at: string }>>,
  self: string,
  now: Date,
): HostInfo | null {
  let best: HostInfo | null = null;
  for (const [deviceId, c] of Object.entries(caps)) {
    if (deviceId === self || !c.canHost) continue;
    if (now.getTime() - Date.parse(c.at) > HOST_FRESH_MS) continue;
    if (!best || c.at > best.at) best = { ...c, deviceId };
  }
  return best;
}

// ---------- requester ----------

export type RelayOutcome =
  | { readonly status: 'OK'; readonly text: string }
  | { readonly status: 'TIMEOUT' | 'DECLINED' | 'UNAVAILABLE' };

/** Waits for answers by request id; the inbox watcher resolves them. */
export class RelayWaiters {
  private readonly pending = new Map<string, (r: RelayResponse) => void>();
  wait(id: string, timeoutMs: number): Promise<RelayResponse | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, timeoutMs);
      this.pending.set(id, (r) => {
        clearTimeout(timer);
        this.pending.delete(id);
        resolve(r);
      });
    });
  }
  resolve(r: RelayResponse): boolean {
    const f = this.pending.get(r.id);
    if (!f) return false;
    f(r);
    return true;
  }
}

export async function sendRelay(
  deps: CircleDeps,
  m: HearthMembership,
  host: HostInfo,
  prompt: string,
  batch: JudgeBatch,
  waiters: RelayWaiters,
  timeoutMs = RELAY_TIMEOUT_MS,
): Promise<RelayOutcome> {
  const id = deps.crypto.randomId();
  const req = {
    t: 'judge-req',
    v: HEARTH_FORMAT,
    id,
    from: m.device.pub,
    name: m.deviceName,
    prompt,
    questions: batch.questions.map((q) => ({ label: q.label, qhash: q.qhash })),
    at: deps.now().toISOString(),
  };
  const sealed = await deps.crypto.sealTo(host.pub, inboxAad(m.keys.circle, id), req);
  const answer = waiters.wait(id, timeoutMs);
  try {
    await deps.mailbox.put(m.keys.circle, 'hearthInbox', id, sealed, {
      v: HEARTH_FORMAT,
      rk: await deps.crypto.keyId(host.pub),
      purpose: 'HEARTH_RELAY_REQUEST',
      rung: 'FAMILY_DEVICE',
    });
  } catch {
    return { status: 'UNAVAILABLE' };
  }
  const res = await answer;
  if (!res) {
    await deps.mailbox.remove(m.keys.circle, 'hearthInbox', id);
    return { status: 'TIMEOUT' };
  }
  return res.status === 'OK' && res.text !== undefined
    ? { status: 'OK', text: res.text }
    : { status: res.status === 'DECLINED' ? 'DECLINED' : 'UNAVAILABLE' };
}

/** Opens inbox items addressed to this device: answers to resolve, requests to serve. */
export async function readInbox(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
): Promise<{
  readonly requests: readonly RelayRequest[];
  readonly responses: readonly RelayResponse[];
}> {
  const requests: RelayRequest[] = [];
  const responses: RelayResponse[] = [];
  for (const it of items) {
    let raw: unknown;
    try {
      raw = await deps.crypto.openWith(m.device.priv, inboxAad(m.keys.circle, it.id), it.box);
    } catch {
      continue;
    }
    const res = parseRelayResponse(raw);
    if (res) {
      responses.push(res);
      await deps.mailbox.remove(m.keys.circle, 'hearthInbox', it.id);
      continue;
    }
    const req = parseRelayRequest(raw);
    // A request's id is its document id (so the host can delete it once answered).
    if (req && req.id === it.id) requests.push(req);
    else await deps.mailbox.remove(m.keys.circle, 'hearthInbox', it.id);
  }
  return { requests, responses };
}

// ---------- host ----------

/** Runs one prompt on this device only (DeviceModelPort.readText is ONLY_ON_DEVICE). */
export type HostModel = (req: RelayRequest) => Promise<string>;

export async function answerRelay(
  deps: CircleDeps,
  m: HearthMembership,
  req: RelayRequest,
  status: RelayStatus,
  model: HostModel,
): Promise<RelayStatus> {
  let final: RelayStatus = status;
  let text: string | undefined;
  if (status === 'OK') {
    try {
      text = await model(req);
    } catch {
      final = 'UNAVAILABLE';
    }
  }
  const id = deps.crypto.randomId();
  const res = {
    t: 'judge-res',
    v: HEARTH_FORMAT,
    id: req.id,
    status: final,
    ...(final === 'OK' && text !== undefined && { text }),
  };
  const sealed = await deps.crypto.sealTo(req.from, inboxAad(m.keys.circle, id), res);
  await deps.mailbox.put(m.keys.circle, 'hearthInbox', id, sealed, {
    v: HEARTH_FORMAT,
    rk: await deps.crypto.keyId(req.from),
    purpose: 'HEARTH_RELAY_SERVE',
    rung: 'FAMILY_DEVICE',
  });
  // A request is stored under its own id: answered, it is deleted.
  await deps.mailbox.remove(m.keys.circle, 'hearthInbox', req.id);
  return final;
}

export { JUDGE_RESPONSE_SCHEMA };

// ---------- the ladder as a judge ----------

export interface LadderContext {
  readonly deviceReady: () => Promise<boolean>;
  readonly host: () => HostInfo | null;
  readonly familyAllowed: () => boolean;
  readonly relay: (host: HostInfo, prompt: string, batch: JudgeBatch) => Promise<RelayOutcome>;
  readonly onChoice?: (c: LadderChoice) => void;
}

/** A judge that climbs down the ladder. Each call re-reads every setting (PRV-01). */
export function ladderJudge(ctx: LadderContext, local: JudgePort) {
  return async (
    summary: DeidentifiedSummary,
    batch: JudgeBatch,
    mode: PrivacyMode,
  ): Promise<JudgeResult> => {
    const host = ctx.host();
    const choice = chooseRung({
      deviceReady: await ctx.deviceReady(),
      familyAllowed: ctx.familyAllowed(),
      familyHostReady: host !== null,
      cloudConsent: mode === 'CLOUD_BACKUP',
      // The model adapter applies the Remote Config kill switch itself (it can only narrow).
      cloudAllowed: true,
    });
    ctx.onChoice?.(choice);
    const tag = (r: JudgeResult, rung: JudgeRung): JudgeResult => ({ ...r, rung });
    switch (choice.rung) {
      case 'THIS_DEVICE':
        return tag(await local.judge(summary, batch, 'DEVICE_ONLY'), 'THIS_DEVICE');
      case 'FAMILY_DEVICE': {
        const out = await ctx.relay(host as HostInfo, buildJudgePrompt(summary, batch), batch);
        if (out.status === 'OK')
          return {
            reply: { kind: 'TEXT', text: out.text },
            source: 'ON_DEVICE',
            rung: 'FAMILY_DEVICE',
          };
        // Fail closed: a timeout or a refusal leaves this batch Unknown (and retried next time).
        return {
          reply: { kind: 'ERROR', error: out.status === 'TIMEOUT' ? 'TIMEOUT' : 'BUSY' },
          source: null,
          rung: 'FAMILY_DEVICE',
        };
      }
      case 'CLOUD': {
        const r = await local.judge(summary, batch, 'CLOUD_BACKUP');
        return tag(r, r.source === 'ON_DEVICE' ? 'THIS_DEVICE' : 'CLOUD');
      }
      case 'RULES_ONLY':
        return { reply: { kind: 'ERROR', error: 'SDK' }, source: null, rung: 'RULES_ONLY' };
    }
  };
}

// ---------- the demo's simulated laptop: answers from the prepared demo pack ----------

/**
 * Builds a judge reply from prepared verdicts (the public demo pack, computed in advance for the
 * synthetic patients). Each verdict cites the known facts the prompt lists for its question; an
 * unknown or missing verdict is UNKNOWN. The requester's validator still checks everything.
 */
export function packReply(
  prompt: string,
  req: RelayRequest,
  verdictOf: (qhash: string) => string | undefined,
): string {
  const unknownLabels = new Set(
    prompt
      .split('\n')
      .filter((l) => /^F\d+ \S+=UNKNOWN\b/.test(l))
      .map((l) => l.split(' ')[0] ?? ''),
  );
  const factsOf = new Map<string, string[]>();
  for (const line of prompt.split('\n')) {
    const m = /^(q[1-5]) .*\[facts: ([^\]]*)\]$/.exec(line);
    if (m?.[1])
      factsOf.set(
        m[1],
        (m[2] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s && !unknownLabels.has(s)),
      );
  }
  return JSON.stringify(
    req.questions.map((q) => {
      const v = verdictOf(q.qhash);
      const facts = factsOf.get(q.label) ?? [];
      return v === 'APPLIES' || v === 'DOES_NOT_APPLY'
        ? { id: q.label, verdict: facts.length > 0 ? v : 'UNKNOWN', facts }
        : { id: q.label, verdict: 'UNKNOWN', facts: [] };
    }),
  );
}
