// On-device audit of the judge (the pure half). An on-device model is weakest on numbers:
// thresholds, "more than" against "at least", units, equal values, months against days. So every
// definite verdict a device gives (APPLIES or DOES_NOT_APPLY, accepted by the validator) is asked
// again, one question at a time, with a stricter prompt that makes the model copy the fact value and
// compare it before it answers. The answer is kept only when both readings agree; anything else
// fails closed to UNKNOWN. Like the judge prompt, the audit prompt can only be built from the
// de-identified summary and a public question, and it only ever shows the facts that question lists.
// The Kotlin and Swift engines port this file; packages/conformance/vectors/audit-*.json keep the
// three identical.
import type { DeidentifiedSummary } from '../dataClasses';
import type { JudgeQuestion, JudgeReply, ValidatedVerdict } from './judge';
import type { Verdict } from './types';

/** The audit's structured output. `value` and `check` give the model room to compare; only
 * `verdict` is used. */
export const AUDIT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    value: { type: 'string' },
    check: { type: 'string' },
    verdict: { type: 'string', enum: ['TRUE', 'FALSE', 'UNKNOWN'] },
  },
  required: ['value', 'check', 'verdict'],
} as const;

/** The audit prompt for one question: only the summary lines that question lists. */
export function buildAuditPrompt(summary: DeidentifiedSummary, q: JudgeQuestion): string {
  const lines = summary.lines.filter((l) => q.facts.includes(l.factId)).map((l) => l.text);
  return [
    'You check ONE statement about a patient against the FACTS. Be strict: most mistakes come from numbers.',
    'Steps: 1) copy the fact value the statement depends on into "value". 2) in "check", compare it with the statement exactly: watch units, "at least" (>=) vs "more than" (>), equal values, and months vs days. 3) verdict TRUE only if the facts prove the statement, FALSE only if they disprove it, otherwise UNKNOWN.',
    '',
    'FACTS',
    ...(lines.length > 0 ? lines : ['(none)']),
    '',
    'STATEMENT',
    q.question,
    '',
    'Return only JSON: {"value":"…","check":"…","verdict":"TRUE|FALSE|UNKNOWN"}',
  ].join('\n');
}

/** The questions of a validated batch that the audit asks again: accepted, definite verdicts. */
export function auditTargets(
  validated: readonly ValidatedVerdict[],
  batch: { readonly questions: readonly JudgeQuestion[] },
): JudgeQuestion[] {
  const definite = new Set(
    validated.filter((v) => v.reason === 'ACCEPTED' && v.verdict !== 'UNKNOWN').map((v) => v.qhash),
  );
  return batch.questions.filter((q) => definite.has(q.qhash));
}

function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

const AUDIT_KEYS: ReadonlySet<string> = new Set(['value', 'check', 'verdict']);

/**
 * The audit's verdict, read strictly: one object with only `value`, `check` and `verdict`, all
 * strings, `verdict` one of TRUE, FALSE, UNKNOWN. Anything else, or an error, is null.
 */
export function readAuditReply(reply: JudgeReply): Verdict | null {
  if (reply.kind === 'ERROR') return null;
  let payload: unknown;
  if (reply.kind === 'TOOL') payload = reply.args;
  else {
    try {
      payload = JSON.parse(unfence(reply.text));
    } catch {
      return null;
    }
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return null;
  const o = payload as Record<string, unknown>;
  if (Object.keys(o).some((k) => !AUDIT_KEYS.has(k))) return null;
  if (typeof o.value !== 'string' || typeof o.check !== 'string') return null;
  switch (o.verdict) {
    case 'TRUE':
      return 'APPLIES';
    case 'FALSE':
      return 'DOES_NOT_APPLY';
    case 'UNKNOWN':
      return 'UNKNOWN';
    default:
      return null;
  }
}

/**
 * Combines a validated verdict with its audit. An accepted definite verdict stays only when the
 * audit agrees. A disagreement (including an audit UNKNOWN) is a definitive UNKNOWN; an audit that
 * could not be read (an error, a malformed reply, or an answer not computed on the device: pass
 * null) is a transient UNKNOWN that stays out of the cache, so the next screening asks again.
 * Verdicts that were not audited pass through unchanged.
 */
export function applyAudit(v: ValidatedVerdict, audit: Verdict | null): ValidatedVerdict {
  if (v.reason !== 'ACCEPTED' || v.verdict === 'UNKNOWN') return v;
  if (audit === v.verdict) return v;
  return {
    label: v.label,
    qhash: v.qhash,
    verdict: 'UNKNOWN',
    reason: audit === null ? 'AUDIT_FAILED' : 'AUDIT_DISAGREED',
    facts: [],
    cacheable: audit !== null,
  };
}
