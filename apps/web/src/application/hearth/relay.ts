// Hearth inference relay (PRV-14): rung 2 of the privacy ladder. A device without an on-device
// model sends the SAME de-identified judge prompt it would build anyway (buildJudgePrompt),
// sealed to a family device's public key, through the circle's inbox. The host runs it with
// Firebase AI Logic ONLY_ON_DEVICE and seals the reply back. The requester runs the SAME
// fail-closed validator on it; a timeout or a refusal becomes Unknown. No cloud model is involved.
// The on-device audit travels too: the requester sends an audit prompt per question (built by
// buildAuditPrompt from the same de-identified summary, so nothing new leaves), the host asks
// again on its own device each question it answered definitely, and the requester keeps a verdict
// only when both readings agree, exactly as it does for its own device's answers.
import {
  buildAuditPrompt,
  buildJudgePrompt,
  MAX_AUDIT_PROMPT_CHARS,
  MAX_AUDIT_REPLY_CHARS,
  relayAuditLabels,
  chooseRung,
  HEARTH_FORMAT,
  inboxAad,
  isDirectSignal,
  JUDGE_RESPONSE_SCHEMA,
  parseJson,
  selectHost,
  parseRelayRequest,
  parseRelayResponse,
  type CapsInfo,
  type MemberInfo,
  type DeidentifiedSummary,
  type JudgeBatch,
  type JudgeReply,
  type JudgeRung,
  type LadderChoice,
  type RelayAudit,
  type RelayRequest,
  type RelayResponse,
  type RelayStatus,
} from '../../domain';
import type { JudgePort, JudgeResult, PrivacyMode } from '../patient/ports';
import type { CircleDeps } from './circle';
import type { MailItem } from './ports';
import { openSignedWith, sealSignedTo, verified } from './signed';
import type { HearthMembership } from './state';

/** The host may need a person to tap "Answer": wait this long, then the batch stays Unknown. */
export const RELAY_TIMEOUT_MS = 90_000;
/** Hosts refresh their note this often while they are open. */
export const HOST_HEARTBEAT_MS = 5 * 60_000;

/** A host, as the owner-signed roster knows it: requests are sealed to the roster key only. */
export type HostInfo = CapsInfo & {
  readonly deviceId: string;
  readonly at: string;
  /** The roster's signing key for this host: its answers must verify under it. */
  readonly sig: string;
};

/**
 * The host to use, chosen by the shared selectHost rules (owner or caregiver only, recent and not
 * from the future), with its roster keys; or null.
 */
export function pickHost(
  caps: Readonly<Record<string, CapsInfo & { readonly at: string }>>,
  members: Readonly<Record<string, MemberInfo>>,
  self: string,
  now: Date,
): HostInfo | null {
  const candidates = Object.entries(caps).flatMap(([deviceId, c]) => {
    const member = members[deviceId];
    return member ? [{ deviceId, role: member.role, canHost: c.canHost, at: c.at }] : [];
  });
  const id = selectHost(candidates, self, now.getTime());
  const c = id === null ? undefined : caps[id];
  const member = id === null ? undefined : members[id];
  // Never the advertised key: the one the owner put in the roster.
  return id && c && member ? { ...c, pub: member.pub, sig: member.sig, deviceId: id } : null;
}

// ---------- requester ----------

export type RelayOutcome =
  | {
      readonly status: 'OK';
      readonly text: string;
      /** The host's audit replies by label, when it ran the audit. */
      readonly audits?: Readonly<Record<string, string>>;
    }
  | { readonly status: 'TIMEOUT' | 'DECLINED' | 'UNAVAILABLE' };

/** The audit prompt of each question, from the same de-identified summary as the judge prompt. */
export function relayAudits(summary: DeidentifiedSummary, batch: JudgeBatch): RelayAudit[] {
  return batch.questions
    .map((q) => ({ label: q.label, prompt: buildAuditPrompt(summary, q) }))
    .filter((a) => a.prompt.length <= MAX_AUDIT_PROMPT_CHARS);
}

/** Waits for answers by request id, each from one expected signer; the inbox watcher resolves. */
export class RelayWaiters {
  private readonly pending = new Map<
    string,
    { readonly sig: string; readonly done: (r: RelayResponse) => void }
  >();
  wait(id: string, sig: string, timeoutMs: number): Promise<RelayResponse | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        resolve(null);
      }, timeoutMs);
      this.pending.set(id, {
        sig,
        done: (r) => {
          clearTimeout(timer);
          this.pending.delete(id);
          resolve(r);
        },
      });
    });
  }
  /** Who must have signed the answer to this request (undefined: nothing is waiting). */
  expected(id: string): string | undefined {
    return this.pending.get(id)?.sig;
  }
  resolve(r: RelayResponse): boolean {
    const p = this.pending.get(r.id);
    if (!p) return false;
    p.done(r);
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
  audits: readonly RelayAudit[] = [],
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
    ...(audits.length > 0 && { audits }),
  };
  const sealed = await sealSignedTo(deps, m.device, host.pub, inboxAad(m.keys.circle, id), req);
  const answer = waiters.wait(id, host.sig, timeoutMs);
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
    ? { status: 'OK', text: res.text, ...(res.audits && { audits: res.audits }) }
    : { status: res.status === 'DECLINED' ? 'DECLINED' : 'UNAVAILABLE' };
}

/**
 * Opens inbox items addressed to this device. A request is kept only when a roster member signed
 * it with the key that also receives the answer; an answer only when the host this device is
 * waiting on signed it. Anything else is deleted unread.
 */
export async function readInbox(
  deps: CircleDeps,
  m: HearthMembership,
  items: readonly MailItem[],
  members: Readonly<Record<string, MemberInfo>>,
  waiters: RelayWaiters,
): Promise<{
  readonly requests: readonly RelayRequest[];
  readonly responses: readonly RelayResponse[];
}> {
  const requests: RelayRequest[] = [];
  const responses: RelayResponse[] = [];
  const remove = (id: string) => deps.mailbox.remove(m.keys.circle, 'hearthInbox', id);
  for (const it of items) {
    const aad = inboxAad(m.keys.circle, it.id);
    const signed = await openSignedWith(deps, m.device.priv, aad, it.box);
    if (!signed) continue; // not for this key
    const raw = parseJson(signed.m);
    if (isDirectSignal(raw)) continue; // the direct link's signalling: DirectHub reads it
    const peekRes = parseRelayResponse(raw);
    if (peekRes) {
      const expected = waiters.expected(peekRes.id);
      const res = parseRelayResponse(await verified(deps, signed, aad, expected));
      if (res) responses.push(res);
      await remove(it.id);
      continue;
    }
    const peekReq = parseRelayRequest(raw);
    const sender = peekReq ? Object.values(members).find((x) => x.pub === peekReq.from) : undefined;
    // Not (yet) in the verified roster: leave it; it is read again when the roster arrives, and
    // the TTL policy deletes it otherwise.
    if (peekReq && !sender) continue;
    const req = sender ? parseRelayRequest(await verified(deps, signed, aad, sender.sig)) : null;
    // A request's id is its document id (so the host can delete it once answered).
    if (req && req.id === it.id) requests.push(req);
    else await remove(it.id);
  }
  return { requests, responses };
}

// ---------- host ----------

/** Runs one prompt on this device only (DeviceModelPort.readText is ONLY_ON_DEVICE). */
export type HostModel = (req: RelayRequest) => Promise<string>;
/** Runs one audit prompt on this device only (the audit's own response schema). */
export type HostAudit = (prompt: string) => Promise<string>;

/**
 * The host's audit: each question its own reply answered definitely is asked again, one at a
 * time, with the requester's audit prompt. A reading that fails or is too long is left out (the
 * requester then keeps that question Unknown).
 */
export async function runRelayAudits(
  req: RelayRequest,
  text: string,
  audit: HostAudit,
): Promise<Record<string, string>> {
  const definite = new Set(relayAuditLabels(text));
  const out: Record<string, string> = {};
  for (const a of req.audits ?? []) {
    if (!definite.has(a.label)) continue;
    try {
      const reply = await audit(a.prompt);
      if (reply.length <= MAX_AUDIT_REPLY_CHARS) out[a.label] = reply;
    } catch {
      // Not read: fails closed on the requester.
    }
  }
  return out;
}

export async function answerRelay(
  deps: CircleDeps,
  m: HearthMembership,
  req: RelayRequest,
  status: RelayStatus,
  model: HostModel,
  audit?: HostAudit,
): Promise<RelayStatus> {
  let final: RelayStatus = status;
  let text: string | undefined;
  let audits: Record<string, string> | undefined;
  if (status === 'OK') {
    try {
      text = await model(req);
      if (audit && req.audits) audits = await runRelayAudits(req, text, audit);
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
    ...(final === 'OK' && audits && { audits }),
  };
  // req.from was matched against the roster when the request was read.
  const sealed = await sealSignedTo(deps, m.device, req.from, inboxAad(m.keys.circle, id), res);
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
  readonly relay: (
    host: HostInfo,
    prompt: string,
    batch: JudgeBatch,
    audits: readonly RelayAudit[],
  ) => Promise<RelayOutcome>;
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
        const out = await ctx.relay(
          host as HostInfo,
          buildJudgePrompt(summary, batch),
          batch,
          relayAudits(summary, batch),
        );
        if (out.status === 'OK')
          return {
            reply: { kind: 'TEXT', text: out.text },
            source: 'ON_DEVICE',
            rung: 'FAMILY_DEVICE',
            ...(out.audits && { audits: auditsByQuestion(out.audits, batch) }),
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

/** The host's audit replies, keyed by question hash for the screening. */
function auditsByQuestion(
  byLabel: Readonly<Record<string, string>>,
  batch: JudgeBatch,
): Record<string, JudgeReply> {
  const out: Record<string, JudgeReply> = {};
  for (const q of batch.questions) {
    const text = byLabel[q.label];
    if (text !== undefined) out[q.qhash] = { kind: 'TEXT', text };
  }
  return out;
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
