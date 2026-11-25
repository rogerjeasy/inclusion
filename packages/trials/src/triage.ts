// triage-program-1 (Daily Pulse): the compile contract and the validation gates, shared by the
// compiler console (which runs them before writing a candidate) and Cloud Functions (which run them
// again before publishing). Deterministic; no AI here. The model only proposes rules from public
// guidance; it never sees a patient and never triages one.
//
// Gates:
//   T1 schema       the program validates against triage-program-1.
//   T2 sources      every source is a CDC or NCI page (an allow-listed host), ids are unique, and
//                   every cite names a listed source. NOTICE lists each source's terms.
//   T3 spans        every cited span (rules and self-care tips) is a verbatim substring of its
//                   source's text.
//   T4 references   rule and tip ids are unique; every scored symptom is in the program and is
//                   rated on that attribute; `sustained` does not nest.
//   T5 safety floor the CDC fever rule is present: RED at 38.0 °C or lower (a compiled program can
//                   never drop or loosen it).
import type {
  Condition,
  TriageProgram1,
} from '@inclusion/schema/generated/ts/triage-program-1.d.ts';
import { validateTriageProgram } from '@inclusion/schema/validate';
import { normalizeText } from './text.ts';

export type { TriageProgram1 };

export type TriageGate = 'T1' | 'T2' | 'T3' | 'T4' | 'T5';

export interface TriageGateFailure {
  readonly gate: TriageGate;
  readonly code: string;
  /** A rule or source ID. Never free text. */
  readonly detail?: string;
}

export interface TriageGateResult {
  readonly pass: boolean;
  readonly failures: readonly TriageGateFailure[];
}

/** The US-government hosts a triage source may come from (CDC and NCI). */
const SOURCE_HOSTS = ['www.cdc.gov', 'www.cancer.gov', 'healthcaredelivery.cancer.gov'];
/** CDC: "Call your doctor immediately if you have a temperature of 100.4ºF (38ºC) or higher." */
export const FEVER_FLOOR_C = 38.0;

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.hostname : null;
  } catch {
    return null;
  }
}

function walk(c: Condition, visit: (c: Condition, depth: number) => void, depth = 0): void {
  visit(c, depth);
  if (c.op === 'any' || c.op === 'all') for (const a of c.args) walk(a, visit, depth);
  if (c.op === 'sustained') walk(c.when, visit, depth + 1);
}

/** Runs every gate. A program passes only with no failure at all. */
export function runTriageGates(input: unknown): TriageGateResult {
  const schema = validateTriageProgram(input);
  if (!schema.ok) {
    return {
      pass: false,
      failures: schema.errors.slice(0, 20).map((e) => ({ gate: 'T1', code: 'SCHEMA', detail: e })),
    };
  }
  const p = input as TriageProgram1;
  const failures: TriageGateFailure[] = [];

  // T2
  const sources = new Map<string, string>();
  for (const s of p.sources) {
    const host = hostOf(s.url);
    if (host === null || !SOURCE_HOSTS.includes(host))
      failures.push({ gate: 'T2', code: 'NOT_PUBLIC_DOMAIN', detail: s.id });
    if (sources.has(s.id)) failures.push({ gate: 'T2', code: 'DUPLICATE_SOURCE', detail: s.id });
    sources.set(s.id, normalizeText(s.text));
  }

  // T3
  const cites = [
    { owner: 'scale', cite: p.scale.cite },
    ...p.rules.flatMap((r) => r.cites.map((cite) => ({ owner: r.id, cite }))),
    ...(p.tips ?? []).flatMap((t) => t.cites.map((cite) => ({ owner: t.id, cite }))),
  ];
  for (const { owner, cite } of cites) {
    const text = sources.get(cite.source);
    if (text === undefined) {
      failures.push({ gate: 'T2', code: 'UNKNOWN_SOURCE', detail: owner });
      continue;
    }
    const span = normalizeText(cite.span);
    if (span.length === 0 || !text.includes(span))
      failures.push({ gate: 'T3', code: 'SPAN_NOT_VERBATIM', detail: owner });
  }

  // T4
  const symptoms = new Map<string, readonly string[]>();
  for (const s of p.symptoms) {
    if (symptoms.has(s.id)) failures.push({ gate: 'T4', code: 'DUPLICATE_SYMPTOM', detail: s.id });
    symptoms.set(s.id, s.attributes);
  }
  const references = (id: string, when: Condition) =>
    walk(when, (c, depth) => {
      if (c.op === 'scoreAtLeast' && !(symptoms.get(c.symptom) ?? []).includes(c.attribute))
        failures.push({ gate: 'T4', code: 'UNRATED_ATTRIBUTE', detail: id });
      if (c.op === 'sustained' && depth > 0)
        failures.push({ gate: 'T4', code: 'NESTED_SUSTAINED', detail: id });
    });
  const ruleIds = new Set<string>();
  for (const r of p.rules) {
    if (ruleIds.has(r.id)) failures.push({ gate: 'T4', code: 'DUPLICATE_RULE', detail: r.id });
    ruleIds.add(r.id);
    references(r.id, r.when);
  }
  const tipIds = new Set<string>();
  for (const t of p.tips ?? []) {
    if (tipIds.has(t.id)) failures.push({ gate: 'T4', code: 'DUPLICATE_TIP', detail: t.id });
    tipIds.add(t.id);
    references(t.id, t.when);
  }

  // T5
  const fever = p.rules.some(
    (r) =>
      r.level === 'RED' && r.when.op === 'temperatureAtLeast' && r.when.celsius <= FEVER_FLOOR_C,
  );
  if (!fever) failures.push({ gate: 'T5', code: 'FEVER_RULE_MISSING' });

  return { pass: failures.length === 0, failures };
}

// ---------- The compile contract (ONLY_IN_CLOUD, console) ----------

/** A public page the operator gives the compiler: its metadata and verbatim excerpts. */
export type TriageSource = TriageProgram1['sources'][number];

/**
 * The fixed parts of every compiled program: the compiler proposes the rules and the self-care
 * tips. `tips` are the shipped ones, kept when a reply proposes none.
 */
export interface TriageCompileBase {
  readonly revision: number;
  readonly compilerVersion: string;
  /** YYYY-MM-DD. */
  readonly compiledAt: string;
  readonly scale: TriageProgram1['scale'];
  readonly symptoms: TriageProgram1['symptoms'];
  readonly sources: readonly TriageSource[];
  readonly tips?: TriageProgram1['tips'];
}

/** The prompt for the compile pass: public guidance only, no patient data of any kind. */
export function triageCompilePrompt(base: TriageCompileBase): string {
  const symptoms = base.symptoms
    .map((s) => `- ${s.id} (${s.term}): rated on ${s.attributes.join(', ')}`)
    .join('\n');
  const sources = base.sources
    .map((s) => `SOURCE ${s.id} (${s.publisher}, ${s.url})\n${s.text}`)
    .join('\n\n');
  return [
    'You turn public oncology symptom guidance into triage rules for a symptom diary.',
    'Write only rules the sources state. Every rule must cite one to four spans, copied word for word from one source.',
    'Levels: RED means "call your oncology team now"; AMBER means "tell your care team today".',
    'Ratings use the PRO-CTCAE scales from 0 (none) to 4 (very severe, almost constantly, very much).',
    'Also write self-care tips: plain things the person can do themselves that the sources state, each with a condition for when it shows and one to four spans copied word for word. Tips never change the level.',
    'Conditions: {"op":"temperatureAtLeast","celsius":n}, {"op":"scoreAtLeast","symptom":id,"attribute":a,"value":1-4},',
    '{"op":"sustained","days":2-14,"when":condition}, {"op":"any"|"all","args":[conditions]}.',
    '',
    'SYMPTOMS',
    symptoms,
    '',
    sources,
    '',
    'Return JSON: {"rules":[{"id":"kebab-case","level":"RED"|"AMBER","when":{...},"message":"<one of the advice names>","cites":[{"source":"id","span":"..."}]}],',
    '"tips":[{"id":"kebab-case","when":{...},"message":"<one of the tip names>","cites":[{"source":"id","span":"..."}]}]}.',
  ].join('\n');
}

/** The response schema for the compile pass (the rules and the self-care tips). */
export function triageCompileSchema(): object {
  return {
    type: 'object',
    properties: {
      rules: { type: 'array', items: { type: 'object' } },
      tips: { type: 'array', items: { type: 'object' } },
    },
    required: ['rules'],
  };
}

const unfence = (t: string): string => {
  const s = t.trim();
  const m = /^```(?:json)?\s*\n?([\s\S]*?)\n?```$/.exec(s);
  return m ? (m[1] ?? '').trim() : s;
};

/**
 * Assembles a candidate from the model's reply and the fixed base. Returns null when the reply is
 * not JSON with a rules array; whatever comes back must still pass runTriageGates.
 */
export function assembleTriageProgram(reply: string, base: TriageCompileBase): unknown {
  let payload: unknown;
  try {
    payload = JSON.parse(unfence(reply));
  } catch {
    return null;
  }
  const rules = (payload as { rules?: unknown } | null)?.rules;
  if (!Array.isArray(rules)) return null;
  const proposed = (payload as { tips?: unknown }).tips;
  const tips = Array.isArray(proposed) && proposed.length > 0 ? proposed : base.tips;
  return {
    programVersion: 'triage-program-1',
    revision: base.revision,
    compilerVersion: base.compilerVersion,
    compiledAt: base.compiledAt,
    scale: base.scale,
    symptoms: base.symptoms,
    sources: base.sources,
    rules,
    ...(tips !== undefined && { tips }),
    green: { message: 'keepLogging' },
  };
}
