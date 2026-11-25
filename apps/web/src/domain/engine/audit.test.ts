// The on-device audit (audit.ts). The web is the source of truth for the shared vectors in
// packages/conformance/audit/audit.json, which the Kotlin and Swift ports must reproduce exactly
// (the prompt byte for byte, so replayed device runs stay valid). Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/domain/engine/audit.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyAudit, auditTargets, buildAuditPrompt, readAuditReply } from './audit';
import type { JudgeQuestion, JudgeReply, ValidatedVerdict, ValidationReason } from './judge';
import { summarize } from './summary';
import type { Facts, Verdict } from './types';

const FILE = join(import.meta.dirname, '../../../../../packages/conformance/audit/audit.json');
const NOW = '2026-11-20';
const FACTS: Facts = {
  age_years: { value: 75 },
  lvef_percent: { value: 50, observedAt: '2026-10-01' },
  ecog: { value: 1, observedAt: '2026-11-01' },
  anc: { value: 1.9, observedAt: '2025-01-01' },
} as unknown as Facts;
const summary = summarize(FACTS, NOW);

const question = (label: string, qhash: string, text: string, facts: string[]): JudgeQuestion => ({
  label,
  qhash,
  question: text,
  facts,
});
const QUESTIONS = [
  question('q1', 'sha256:a1', "The patient's LVEF is greater than 50%.", ['lvef_percent']),
  question('q2', 'sha256:a2', 'The patient is younger than 75.', ['age_years']),
  question('q3', 'sha256:a3', "The patient's ANC is at least 1.5 x 10^9/L.", ['anc']),
  question('q4', 'sha256:a4', 'The patient has no brain metastases.', []),
];

const accepted = (q: JudgeQuestion, verdict: Verdict): ValidatedVerdict => ({
  label: q.label,
  qhash: q.qhash,
  verdict,
  reason: 'ACCEPTED',
  facts: q.facts,
  cacheable: true,
});

const rejected = (q: JudgeQuestion, reason: ValidationReason): ValidatedVerdict => ({
  ...accepted(q, 'UNKNOWN'),
  reason,
  facts: [],
});

const text = (t: string): JudgeReply => ({ kind: 'TEXT', text: t });
const REPLIES: { name: string; reply: JudgeReply; expect: Verdict | null }[] = [
  {
    name: 'true',
    reply: text('{"value":"58","check":"58 >= 50","verdict":"TRUE"}'),
    expect: 'APPLIES',
  },
  {
    name: 'false',
    reply: text('{"value":"50","check":"50 is not > 50","verdict":"FALSE"}'),
    expect: 'DOES_NOT_APPLY',
  },
  {
    name: 'unknown',
    reply: text('{"value":"","check":"not stated","verdict":"UNKNOWN"}'),
    expect: 'UNKNOWN',
  },
  {
    name: 'fenced',
    reply: text('```json\n{"value":"1","check":"ok","verdict":"TRUE"}\n```'),
    expect: 'APPLIES',
  },
  {
    name: 'tool call',
    reply: { kind: 'TOOL', args: { value: '1', check: 'ok', verdict: 'FALSE' } },
    expect: 'DOES_NOT_APPLY',
  },
  {
    name: 'judge vocabulary',
    reply: text('{"value":"1","check":"ok","verdict":"APPLIES"}'),
    expect: null,
  },
  {
    name: 'extra field',
    reply: text('{"value":"1","check":"ok","verdict":"TRUE","x":1}'),
    expect: null,
  },
  { name: 'missing check', reply: text('{"value":"1","verdict":"TRUE"}'), expect: null },
  { name: 'number value', reply: text('{"value":1,"check":"ok","verdict":"TRUE"}'), expect: null },
  { name: 'array', reply: text('[{"value":"1","check":"ok","verdict":"TRUE"}]'), expect: null },
  { name: 'prose', reply: text('The statement is TRUE.'), expect: null },
  { name: 'error', reply: { kind: 'ERROR', error: 'TIMEOUT' }, expect: null },
];

const Q1 = QUESTIONS[0] as JudgeQuestion;
const COMBINE: { name: string; first: ValidatedVerdict; audit: Verdict | null }[] = [
  { name: 'agree applies', first: accepted(Q1, 'APPLIES'), audit: 'APPLIES' },
  { name: 'agree does not apply', first: accepted(Q1, 'DOES_NOT_APPLY'), audit: 'DOES_NOT_APPLY' },
  { name: 'flip', first: accepted(Q1, 'APPLIES'), audit: 'DOES_NOT_APPLY' },
  { name: 'audit unknown', first: accepted(Q1, 'DOES_NOT_APPLY'), audit: 'UNKNOWN' },
  { name: 'audit unreadable', first: accepted(Q1, 'APPLIES'), audit: null },
  {
    name: 'not accepted passes through',
    first: rejected(Q1, 'MODEL_UNKNOWN'),
    audit: 'APPLIES',
  },
  {
    name: 'rejected passes through',
    first: rejected(Q1, 'UNCITED'),
    audit: null,
  },
];

function fixture() {
  return {
    format: 'audit-1',
    description:
      'On-device audit of the judge: the prompt (byte for byte), which verdicts are audited, how an audit reply is read, and how it combines with the first verdict.',
    now: NOW,
    facts: FACTS,
    prompts: QUESTIONS.map((q) => ({ question: q, prompt: buildAuditPrompt(summary, q) })),
    targets: {
      questions: QUESTIONS,
      validated: [
        accepted(QUESTIONS[0] as JudgeQuestion, 'APPLIES'),
        accepted(QUESTIONS[1] as JudgeQuestion, 'DOES_NOT_APPLY'),
        rejected(QUESTIONS[2] as JudgeQuestion, 'CITED_UNAVAILABLE_FACT'),
        rejected(QUESTIONS[3] as JudgeQuestion, 'MODEL_UNKNOWN'),
      ],
      expect: ['sha256:a1', 'sha256:a2'],
    },
    replies: REPLIES.map((r) => ({ name: r.name, reply: r.reply, expect: r.expect })),
    combine: COMBINE.map((c) => ({ ...c, expect: applyAudit(c.first, c.audit) })),
  };
}

describe('buildAuditPrompt', () => {
  it('shows only the facts the question lists, from the de-identified summary', () => {
    const p = buildAuditPrompt(summary, Q1);
    const lvef = summary.lines.find((l) => l.factId === 'lvef_percent');
    const age = summary.lines.find((l) => l.factId === 'age_years');
    expect(lvef && p.includes(lvef.text)).toBe(true);
    expect(age && p.includes(age.text)).toBe(false);
    expect(p).toContain("STATEMENT\nThe patient's LVEF is greater than 50%.");
  });

  it('says so when the question lists no facts', () => {
    expect(buildAuditPrompt(summary, QUESTIONS[3] as JudgeQuestion)).toContain('FACTS\n(none)\n');
  });
});

describe('auditTargets', () => {
  it('audits only accepted, definite verdicts', () => {
    const f = fixture();
    expect(auditTargets(f.targets.validated, { questions: QUESTIONS }).map((q) => q.qhash)).toEqual(
      f.targets.expect,
    );
  });
});

describe('readAuditReply', () => {
  it.each(REPLIES)('$name', ({ reply, expect: want }) => {
    expect(readAuditReply(reply)).toBe(want);
  });
});

describe('applyAudit', () => {
  it('keeps a verdict only when the audit agrees', () => {
    expect(applyAudit(accepted(Q1, 'APPLIES'), 'APPLIES')).toEqual(accepted(Q1, 'APPLIES'));
    expect(applyAudit(accepted(Q1, 'APPLIES'), 'DOES_NOT_APPLY')).toMatchObject({
      verdict: 'UNKNOWN',
      reason: 'AUDIT_DISAGREED',
      facts: [],
      cacheable: true,
    });
  });

  it('never caches an answer whose audit could not be read', () => {
    expect(applyAudit(accepted(Q1, 'DOES_NOT_APPLY'), null)).toMatchObject({
      verdict: 'UNKNOWN',
      reason: 'AUDIT_FAILED',
      cacheable: false,
    });
  });

  it('never upgrades: an Unknown or rejected verdict passes through', () => {
    for (const c of COMBINE.slice(5)) expect(applyAudit(c.first, c.audit)).toBe(c.first);
  });
});

describe('shared audit vectors', () => {
  it('matches the file the native ports test against', () => {
    const f = JSON.parse(JSON.stringify(fixture())) as unknown;
    if (process.env.UPDATE_FIXTURES === '1' || !existsSync(FILE))
      writeFileSync(FILE, `${JSON.stringify(f, null, 2)}\n`);
    expect(JSON.parse(readFileSync(FILE, 'utf8'))).toEqual(f);
  });
});
