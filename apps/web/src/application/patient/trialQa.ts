// Trial Q&A (TRI-10): ask one question about one trial, answered by the on-device model from that
// trial's public text only, with the sentences it relied on. It is scoped to the trial and is not
// a health chat: the model may only answer from numbered public sentences, must cite them, and
// says "not found" otherwise. Nothing it says is trusted: an answer without valid citations, or
// any malformed reply, becomes NOT_FOUND (fail closed, like MAT-03). It always runs
// ONLY_ON_DEVICE, because the question itself could contain personal details.
import type { CriteriaProgram } from '../../domain';

export const QA_MAX_QUESTION = 300;
const QA_MAX_ANSWER = 700;
const MAX_SOURCES = 80;
const MAX_SOURCE_CHARS = 400;

export type QaSourceKind = 'SUMMARY' | 'INCLUSION' | 'EXCLUSION' | 'QUESTION' | 'BURDEN' | 'SITES';

export interface QaSource {
  /** "S1", "S2", … as shown to the model. */
  readonly id: string;
  readonly kind: QaSourceKind;
  readonly text: string;
}

export type QaResult =
  | { readonly kind: 'ANSWER'; readonly answer: string; readonly cites: readonly QaSource[] }
  | { readonly kind: 'NOT_FOUND' };

const clip = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, MAX_SOURCE_CHARS);

/** The trial's public sentences, numbered. Only these can reach the prompt besides the question. */
export function qaSources(p: CriteriaProgram): QaSource[] {
  const raw: { kind: QaSourceKind; text: string }[] = [
    { kind: 'SUMMARY', text: p.title },
    ...p.plainSummary
      .split(/(?<=[.!?])\s+/)
      .filter((s) => s.trim().length > 0)
      .map((text) => ({ kind: 'SUMMARY' as const, text })),
    ...p.hard.map((h) => ({
      kind: h.kind === 'INCLUSION' ? ('INCLUSION' as const) : ('EXCLUSION' as const),
      text: h.span,
    })),
    ...p.soft.map((q) => ({ kind: 'QUESTION' as const, text: q.span })),
    ...p.burden.map((b) => ({ kind: 'BURDEN' as const, text: b.span })),
  ];
  const cities = [
    ...new Set(
      p.sites
        .filter((s) => s.status === 'RECRUITING')
        .map((s) => (s.state ? `${s.city}, ${s.state}` : s.city)),
    ),
  ];
  if (cities.length > 0)
    raw.push({
      kind: 'SITES',
      text: `Recruiting sites (${cities.length}): ${cities.slice(0, 25).join('; ')}`,
    });
  const seen = new Set<string>();
  const out: QaSource[] = [];
  for (const r of raw) {
    const text = clip(r.text);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push({ id: `S${out.length + 1}`, kind: r.kind, text });
    if (out.length === MAX_SOURCES) break;
  }
  return out;
}

const LABEL: Readonly<Record<QaSourceKind, string>> = {
  SUMMARY: 'summary',
  INCLUSION: 'who can join',
  EXCLUSION: 'who cannot join',
  QUESTION: 'rule',
  BURDEN: 'what the study asks',
  SITES: 'sites',
};

export function qaSchema(): object {
  return {
    type: 'object',
    properties: {
      found: { type: 'boolean' },
      answer: { type: 'string' },
      cites: { type: 'array', items: { type: 'string' } },
    },
    required: ['found', 'answer', 'cites'],
  };
}

/** Normalizes the question: one line, bounded length. Returns null when it is empty. */
export function cleanQuestion(q: string): string | null {
  const s = q.replace(/\s+/g, ' ').trim().slice(0, QA_MAX_QUESTION);
  return s.length >= 3 ? s : null;
}

export function qaPrompt(sources: readonly QaSource[], question: string): string {
  return [
    'You answer one question about one clinical trial, using ONLY the numbered sentences below.',
    'Rules:',
    '- If the sentences do not answer the question, return {"found":false,"answer":"","cites":[]}.',
    '- Never give medical advice, never say whether the reader can join, and never guess.',
    '- Answer in 1 to 3 short, plain sentences (grade 6 reading level), in English.',
    '- In "cites", list the IDs (like "S3") of every sentence your answer relies on.',
    '',
    'SENTENCES',
    ...sources.map((s) => `${s.id} (${LABEL[s.kind]}): ${s.text}`),
    '',
    'QUESTION',
    question,
    '',
    'Return JSON: {"found":true,"answer":"...","cites":["S1"]}',
  ].join('\n');
}

/** Wording that tells the reader they can or can't join: only the study team decides (I7). */
const VERDICT: readonly RegExp[] = [
  /\b(?:you|you're|you are)\b[^.!?]{0,40}\b(?:eligible|ineligible|qualif(?:y|ies|ied)|accepted|a (?:good )?(?:fit|match|candidate))\b/i,
  /\b(?:you|you're|you are)\b[^.!?]{0,20}\b(?:can|could|should|will|may)\s+(?:not\s+)?(?:join|enrol+|take part|participate|sign up)\b/i,
  /\b(?:may|might|would) be eligible\b/i,
];

function unfence(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(t);
  return m ? (m[1] ?? '').trim() : t;
}

/** Fail-closed validation: every cited ID must exist, and an answer needs at least one cite. */
export function validateQa(reply: string, sources: readonly QaSource[]): QaResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(reply));
  } catch {
    return { kind: 'NOT_FOUND' };
  }
  if (typeof parsed !== 'object' || parsed === null) return { kind: 'NOT_FOUND' };
  const r = parsed as { found?: unknown; answer?: unknown; cites?: unknown };
  if (r.found !== true || typeof r.answer !== 'string' || !Array.isArray(r.cites))
    return { kind: 'NOT_FOUND' };
  const answer = r.answer.replace(/\s+/g, ' ').trim();
  if (answer.length === 0 || answer.length > QA_MAX_ANSWER) return { kind: 'NOT_FOUND' };
  // The answer must not claim a verdict about the reader (invariant I7).
  if (VERDICT.some((re) => re.test(answer))) return { kind: 'NOT_FOUND' };
  if (r.cites.some((c) => typeof c !== 'string')) return { kind: 'NOT_FOUND' };
  const byId = new Map(sources.map((s) => [s.id, s]));
  const ids = [...new Set((r.cites as string[]).map((c) => c.trim()))];
  if (ids.length === 0 || ids.some((id) => !byId.has(id))) return { kind: 'NOT_FOUND' };
  const cites = ids.map((id) => byId.get(id) as QaSource);
  // Every number in the answer must come from the cited sentences (no invented doses or dates).
  const cited = cites.map((c) => c.text).join(' ');
  const numbers = answer.match(/\d+(?:[.,]\d+)?/g) ?? [];
  if (numbers.some((n) => !cited.includes(n))) return { kind: 'NOT_FOUND' };
  return { kind: 'ANSWER', answer, cites };
}
