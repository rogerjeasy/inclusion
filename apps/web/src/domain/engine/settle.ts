// Deterministic soft-question settler. The simplest soft questions (an ECOG range, a Karnofsky
// threshold read from ECOG, a lab value against a threshold, an age range) are answered by rules,
// so they never reach a model. A wrong "does not apply" hides a trial and a wrong "applies"
// misleads, so it fails closed: a question is settled only when the WHOLE sentence matches a strict
// template, and only from confirmed, fresh facts the question lists. Anything else (a qualifier
// such as "without transfusion", "within 14 days", "per protocol", a condition such as "if age < 16",
// a unit that does not map exactly to the catalog's unit, a negation) returns null: the model
// decides. The Kotlin and Swift engines port this file; packages/conformance/vectors/settle-*.json
// keep the three identical.
//
// Units follow facts-onc-1 (packages/schema): anc and platelets in 10^9/L (= 10^3/µL, so a
// platelet value of 80 is 80,000/mm³), hemoglobin in g/dL, creatinine_clearance in mL/min,
// estimated_gfr in mL/min/1.73 m², bilirubin/AST/ALT as multiples of the upper limit of normal,
// lvef_percent in %, age_years in completed years, ecog 0–4.
//
// Logic is three-valued (true, false, cannot tell). "A or B": true when either side is true; false
// only when both are false. "A and B": false when either is false; true only when both are true.
// A disjunct that matches no template ("…, or ECOG 2 with sponsor approval") can only make the
// sentence true through the other side, never false.
import { parseIsoDate, type CivilDate } from './dates';
import { resolveFact } from './facts';
import type { CriteriaProgram, Facts, Verdict, Verdicts } from './types';

type Op = '>=' | '<=' | '>' | '<' | '=';

type Expr =
  | { readonly kind: 'cmp'; readonly fact: string; readonly op: Op; readonly value: number }
  | { readonly kind: 'in'; readonly fact: string; readonly values: readonly number[] }
  /** Karnofsky performance status, read from ECOG through KPS_BANDS. */
  | { readonly kind: 'kps'; readonly op: Op; readonly value: number }
  | { readonly kind: 'all' | 'any'; readonly args: readonly Expr[] }
  /** "AST or ALT …", "AST/ALT …": read either way, so settled only when both sides agree. */
  | { readonly kind: 'agree'; readonly args: readonly Expr[] }
  /** A disjunct no template matches. */
  | { readonly kind: 'open' };

const OPEN: Expr = { kind: 'open' };

/**
 * The Karnofsky scores each ECOG grade can correspond to. Published conversion tables disagree by
 * one step (ECOG-ACRIN: 1 ↔ 80–90, 2 ↔ 60–70; others: 1 ↔ 70–80, 2 ↔ 50–60), so each band is the
 * union of both: a KPS question is settled only when every score in the band agrees.
 */
export const KPS_BANDS: readonly (readonly [number, number])[] = [
  [90, 100],
  [70, 90],
  [50, 70],
  [30, 50],
  [10, 30],
];

// ---------- Evaluation ----------

interface Ctx {
  readonly facts: Facts;
  readonly allowed: ReadonlySet<string>;
  readonly now: CivilDate;
}

/** A known numeric value of a fact the question lists, or null. */
function value(ctx: Ctx, fact: string): number | null {
  if (!ctx.allowed.has(fact)) return null;
  const r = resolveFact(ctx.facts, fact, ctx.now);
  return r.state === 'SCALAR' && typeof r.value === 'number' ? r.value : null;
}

function compare(v: number, op: Op, t: number): boolean {
  const eq = Math.abs(v - t) <= 1e-9 * Math.max(1, Math.abs(t));
  switch (op) {
    case '>=':
      return eq || v > t;
    case '<=':
      return eq || v < t;
    case '>':
      return !eq && v > t;
    case '<':
      return !eq && v < t;
    case '=':
      return eq;
  }
}

function evaluate(e: Expr, ctx: Ctx): boolean | null {
  switch (e.kind) {
    case 'cmp': {
      const v = value(ctx, e.fact);
      if (v === null) return null;
      // Ages are completed years: someone who is 18 may be 18.0 or 18.9, so "older than 18" is
      // undecided at exactly 18.
      if (e.fact === 'age_years' && e.op === '>' && v === e.value) return null;
      return compare(v, e.op, e.value);
    }
    case 'in': {
      const v = value(ctx, e.fact);
      return v === null ? null : e.values.includes(v);
    }
    case 'kps': {
      const ecog = value(ctx, 'ecog');
      const band = ecog === null ? undefined : KPS_BANDS[ecog];
      if (!band || e.op === '=') return null;
      const lo = compare(band[0], e.op, e.value);
      const hi = compare(band[1], e.op, e.value);
      return lo === hi ? lo : null;
    }
    case 'all': {
      const vs = e.args.map((a) => evaluate(a, ctx));
      if (vs.includes(false)) return false;
      return vs.every((v) => v === true) ? true : null;
    }
    case 'any': {
      const vs = e.args.map((a) => evaluate(a, ctx));
      if (vs.includes(true)) return true;
      return vs.every((v) => v === false) ? false : null;
    }
    case 'agree': {
      const vs = e.args.map((a) => evaluate(a, ctx));
      if (vs.some((v) => v === null)) return null;
      return vs.every((v) => v === vs[0]) ? (vs[0] ?? null) : null;
    }
    case 'open':
      return null;
  }
}

// ---------- Normalization ----------

const COMPARATORS: readonly (readonly [RegExp, string])[] = [
  [
    /\b(?:greater than or equal to|more than or equal to|higher than or equal to|equal to or greater than|equal to or more than|equal to or higher than|not less than|no less than|at least|a minimum of|at or above)\b/g,
    ' >= ',
  ],
  [
    /\b(?:less than or equal to|lower than or equal to|equal to or less than|equal to or lower than|not more than|no more than|not greater than|no greater than|not higher than|no higher than|not exceeding|not to exceed|at most|a maximum of|at or below)\b/g,
    ' <= ',
  ],
  [/\b(?:greater than|more than|higher than|in excess of|above|over)\b/g, ' > '],
  [/\b(?:less than|lower than|fewer than|below|under)\b/g, ' < '],
];

/** Lower case, one spelling per symbol, comparator words turned into symbols. */
function normalize(q: string): string {
  let s = q
    .replace(/[\u00a0\u2009\u202f]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[≤⩽]/g, '<=')
    .replace(/[≥⩾]/g, '>=')
    .replace(/[×✕]/g, 'x')
    .replace(/[\u2010\u2011\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00b5\u03bc]/g, 'u')
    .replace(/⁹/g, '^9')
    .replace(/³/g, '^3')
    .replace(/²/g, '2')
    .toLowerCase()
    .replace(/\bmcl\b/g, 'ul')
    .replace(/=</g, '<=')
    .replace(/=>/g, '>=');
  for (const [re, sym] of COMPARATORS) s = s.replace(re, sym);
  return s
    .replace(/\s*(<=|>=|<|>)\s*/g, ' $1 ')
    .replace(/(\d)x(?![a-z])/g, '$1 x')
    .replace(/(\d)x(?=uln)/g, '$1 x ')
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')')
    .trim()
    .replace(/\.$/, '');
}

// ---------- Lab thresholds ----------

type UnitClass = 'count' | 'hgb' | 'uln' | 'crcl' | 'egfr' | 'pct';

/** A spelling of a unit and what to divide by to reach the catalog's unit. */
interface Unit {
  readonly re: RegExp;
  readonly div: number;
}

const END = String.raw`(?=$|[ )])`;
const unit = (src: string, div: number): Unit => ({ re: new RegExp(`^(?:${src})${END}`), div });

const UNITS: Readonly<Record<UnitClass, readonly Unit[]>> = {
  // 10^9/L. Superscripts lost in copy ("x 109/L") are still 10^9/L: nothing else reads that way.
  count: [
    unit(String.raw`x ?10 ?(?:\^|e|\*{1,2})? ?9 ?(?:cells ?)?\/ ?l`, 1),
    unit(
      String.raw`(?:x ?10 ?(?:\^|e|\*{1,2})? ?3|k) ?(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)`,
      1,
    ),
    unit(String.raw`(?:cells ?)?\/ ?(?:ul|mm\^?3|cumm|cu ?mm)`, 1000),
  ],
  hgb: [unit(String.raw`g ?\/ ?dl`, 1), unit(String.raw`g ?\/ ?l`, 10)],
  uln: [
    unit(
      String.raw`(?:x|times) (?:the )?(?:institutional )?(?:uln|upper limits? of (?:the )?normal(?: range)?(?: \((?:uln|iuln)\))?)`,
      1,
    ),
  ],
  crcl: [unit(String.raw`ml ?\/ ?min(?:ute)?(?! ?(?:\/|per) ?1\.73)`, 1)],
  egfr: [unit(String.raw`ml ?\/ ?min(?:ute)? ?(?:\/|per) ?1\.73 ?m\^?2`, 1)],
  pct: [unit(String.raw`%|percent`, 1)],
};

interface Subject {
  readonly fact: string;
  readonly cls: UnitClass;
  readonly re: RegExp;
}

const subject = (fact: string, cls: UnitClass, src: string): Subject => ({
  fact,
  cls,
  re: new RegExp(`(?:serum |plasma )?(?:${src})(?![a-z0-9])`, 'y'),
});

const SUBJECTS: readonly Subject[] = [
  subject(
    'anc',
    'count',
    String.raw`(?:absolute neutrophil count|absolute neutrophils|neutrophil count|neutrophils|anc)(?: \(anc\))?`,
  ),
  subject('platelets', 'count', String.raw`(?:platelet count|platelets|plt)(?: \(plt\))?`),
  subject('hemoglobin', 'hgb', String.raw`(?:hemoglobin|haemoglobin|hgb|hb)(?: \((?:hgb|hb)\))?`),
  subject(
    'bilirubin_x_uln',
    'uln',
    String.raw`(?:total serum bilirubin|total bilirubin|bilirubin)(?: \((?:total|tbili|tbil|bili)\))?`,
  ),
  subject(
    'ast_x_uln',
    'uln',
    String.raw`(?:aspartate aminotransferase|aspartate transaminase|ast|sgot)(?: \((?:ast|sgot)\))?`,
  ),
  subject(
    'alt_x_uln',
    'uln',
    String.raw`(?:alanine aminotransferase|alanine transaminase|alt|sgpt)(?: \((?:alt|sgpt)\))?`,
  ),
  subject(
    'creatinine_clearance',
    'crcl',
    String.raw`(?:(?:calculated |estimated )?creatinine clearance|crcl)(?: \(crcl\))?`,
  ),
  subject(
    'estimated_gfr',
    'egfr',
    String.raw`(?:estimated glomerular filtration rate|estimated gfr|egfr)(?: \(egfr\))?`,
  ),
  subject(
    'lvef_percent',
    'pct',
    String.raw`(?:left ventricular ejection fraction|lvef)(?: \(lvef\))?`,
  ),
];

const NUM = String.raw`(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?|\.\d+)`;
const num = (s: string): number => Number(s.replace(/,/g, ''));

/** A unit of `cls` at the start of `s`: its divisor and length. */
function matchUnit(s: string, cls: UnitClass): { div: number; len: number } | null {
  for (const u of UNITS[cls]) {
    const m = u.re.exec(s);
    if (m) return { div: u.div, len: m[0].length };
  }
  return null;
}

/** `<op> <number> <unit>` or `<number> <unit> or more|less`, then an optional equal restatement. */
function threshold(s: string, cls: UnitClass): { op: Op; value: number } | null {
  let op: Op;
  let n: number;
  let rest: string;
  const pre = new RegExp(`^(<=|>=|<|>) ${NUM} ?`).exec(s);
  if (pre) {
    op = pre[1] as Op;
    n = num(pre[2] ?? '');
    const u = matchUnit(s.slice(pre[0].length), cls);
    if (!u) return null;
    n /= u.div;
    rest = s.slice(pre[0].length + u.len).trim();
  } else {
    const bare = new RegExp(`^${NUM} ?`).exec(s);
    if (!bare) return null;
    const u = matchUnit(s.slice(bare[0].length), cls);
    if (!u) return null;
    n = num(bare[1] ?? '') / u.div;
    const post = /^ ?or (more|greater|higher|>|less|lower|fewer|<)(?![a-z])/.exec(
      s.slice(bare[0].length + u.len),
    );
    if (!post) return null;
    op = ['less', 'lower', 'fewer', '<'].includes(post[1] ?? '') ? '<=' : '>=';
    rest = s.slice(bare[0].length + u.len + post[0].length).trim();
  }
  if (rest === '') return { op, value: n };
  // "100,000/mm3 (100 x 10^9/L)": a restatement in another unit, accepted only when it is equal.
  const re = new RegExp(`^\\(${NUM} ?(.*)\\)$`).exec(rest);
  if (!re) return null;
  const u = matchUnit(re[2] ?? '', cls);
  if (!u || u.len !== (re[2] ?? '').length) return null;
  return compare(num(re[1] ?? '') / u.div, '=', n) ? { op, value: n } : null;
}

/** "ast and alt <= 3 x uln", "both alt and ast are <= 2.5 x institutional uln", "lvef >= 50%". */
function lab(s: string, both: boolean): Expr | null {
  const found: Subject[] = [];
  const conns = new Set<string>();
  let pos = 0;
  for (;;) {
    const subj = SUBJECTS.find((x) => {
      x.re.lastIndex = pos;
      return x.re.test(s);
    });
    if (!subj) break;
    found.push(subj);
    pos = subj.re.lastIndex;
    const conn = /(,? and |,? or |, | ?\/ ?| & )/y;
    conn.lastIndex = pos;
    const c = conn.exec(s);
    if (!c) break;
    const next = SUBJECTS.some((x) => {
      x.re.lastIndex = pos + c[0].length;
      return x.re.test(s);
    });
    if (!next) break;
    conns.add(/or|\//.test(c[0]) ? 'or' : /and|&/.test(c[0]) ? 'and' : ',');
    pos += c[0].length;
  }
  if (found.length === 0) return null;
  if (conns.has('and') && conns.has('or')) return null;
  if (conns.has(',') && !conns.has('and') && !conns.has('or')) return null;
  if (both && (found.length < 2 || !conns.has('and'))) return null;
  const cls = found[0]?.cls;
  if (!cls || found.some((x) => x.cls !== cls)) return null;
  const rest = s
    .slice(pos)
    .replace(
      /^ (?:liver enzyme levels?|liver enzymes|levels?|counts?|values?|concentrations?)(?![a-z])/,
      '',
    )
    .replace(/^ (?:are both|is both|are each|both|each|are|is|must be|of|:)(?![a-z])/, '');
  if (!rest.startsWith(' ')) return null;
  const t = threshold(rest.slice(1), cls);
  if (!t) return null;
  const args = [...new Set(found.map((x) => x.fact))].map((fact): Expr => ({
    kind: 'cmp',
    fact,
    op: t.op,
    value: t.value,
  }));
  if (args.length === 1) return args[0] ?? null;
  return { kind: conns.has('or') ? 'agree' : 'all', args };
}

// ---------- Performance status ----------

const ECOG_RE =
  /^(?:eastern cooperative oncology group \(ecog\)|ecog ?\/ ?who|who ?\/ ?ecog|ecog|zubrod)(?: performance status| performance score| ps)?(?: \((?:ecog |who )?ps\))?(?: score| grade)?(?: (?:of|is|=|:))? (.+)$/;

/** "0-2", "0 to 2", "0, 1, or 2", "<= 1", "2 or less", "1". */
function ecog(s: string): Expr | null {
  const m = ECOG_RE.exec(s);
  if (!m) return null;
  const v = m[1] ?? '';
  let r: RegExpExecArray | null;
  if (
    (r = /^(?:from )?([0-5]) ?(?:-|to|through) ?([0-5])(?: \(inclusive\))?$/.exec(v)) ||
    (r = /^between ([0-5]) and ([0-5])(?: \(inclusive\))?$/.exec(v))
  ) {
    const lo = Number(r[1]);
    const hi = Number(r[2]);
    if (lo > hi) return null;
    return {
      kind: 'in',
      fact: 'ecog',
      values: Array.from({ length: hi - lo + 1 }, (_, i) => lo + i),
    };
  }
  if (/^[0-5](?:, [0-5])*,? (?:or|and) [0-5]$/.test(v) || /^[0-5] ?\/ ?[0-5]$/.test(v)) {
    return { kind: 'in', fact: 'ecog', values: (v.match(/[0-5]/g) ?? []).map(Number) };
  }
  if ((r = /^(<=|>=|<|>) ([0-5])$/.exec(v))) {
    return { kind: 'cmp', fact: 'ecog', op: r[1] as Op, value: Number(r[2]) };
  }
  if ((r = /^([0-5]) or (less|lower|better|<|more|greater|higher|worse|>)$/.exec(v))) {
    const op: Op = ['less', 'lower', 'better', '<'].includes(r[2] ?? '') ? '<=' : '>=';
    return { kind: 'cmp', fact: 'ecog', op, value: Number(r[1]) };
  }
  if ((r = /^([0-5])$/.exec(v))) return { kind: 'in', fact: 'ecog', values: [Number(r[1])] };
  return null;
}

const KPS_RE =
  /^(?:karnofsky performance status|karnofsky performance score|karnofsky performance scale|karnofsky score|karnofsky index|karnofsky|kps)(?: \(kps\))?(?: score)?(?: (?:of|is|:))? (.+)$/;

/** "kps >= 70%", "karnofsky performance status of 70 or higher". Lansky is never mapped. */
function kps(s: string): Expr | null {
  const m = KPS_RE.exec(s);
  if (!m) return null;
  const v = m[1] ?? '';
  let r: RegExpExecArray | null;
  let op: Op;
  let n: number;
  if ((r = /^(<=|>=|<|>) (\d{1,3}) ?(?:%|percent)?$/.exec(v))) {
    op = r[1] as Op;
    n = Number(r[2]);
  } else if ((r = /^(\d{1,3}) ?(?:%|percent)? or (more|greater|higher|better|>)$/.exec(v))) {
    op = '>=';
    n = Number(r[1]);
  } else return null;
  return n <= 100 ? { kind: 'kps', op, value: n } : null;
}

// ---------- Age ----------

const YEARS = String.raw`years?(?: old| of age)?`;

/** "at least 18 years old", "18 years of age or older", "between 18 and 75 years of age". */
function age(s: string): Expr | null {
  const v = s
    .replace(/^age (?:is )?/, '')
    .replace(/\bolder than\b/g, '>')
    .replace(/\byounger than\b/g, '<')
    .replace(/\s+/g, ' ');
  const cmp = (op: Op, n: string | undefined): Expr => ({
    kind: 'cmp',
    fact: 'age_years',
    op,
    value: Number(n),
  });
  let r: RegExpExecArray | null;
  if ((r = new RegExp(`^(?:aged )?(<=|>=|<|>) ?(\\d{1,3}) ${YEARS}$`).exec(v))) {
    return cmp(r[1] as Op, r[2]);
  }
  if ((r = new RegExp(`^(?:aged )?(\\d{1,3}) ${YEARS} or (older|more|greater|>)$`).exec(v))) {
    return cmp('>=', r[1]);
  }
  if ((r = new RegExp(`^(?:aged )?(\\d{1,3}) ${YEARS} or (younger|less|<)$`).exec(v))) {
    return cmp('<=', r[1]);
  }
  if (
    (r = new RegExp(`^(?:aged )?(\\d{1,3}) ?(?:-|to) ?(\\d{1,3}) ${YEARS}$`).exec(v)) ||
    (r = new RegExp(`^(?:aged )?between (\\d{1,3}) and (\\d{1,3}) ${YEARS}$`).exec(v)) ||
    (r = new RegExp(`^between the ages of (\\d{1,3}) and (\\d{1,3})(?: ${YEARS})?$`).exec(v))
  ) {
    if (Number(r[1]) > Number(r[2])) return null;
    return { kind: 'all', args: [cmp('>=', r[1]), cmp('<=', r[2])] };
  }
  return null;
}

// ---------- Sentences ----------

/** One clause: an optional "the patient has/is/'s" lead, then one template. */
function clause(s: string, ageContext: boolean): Expr | null {
  let b = s.replace(/^(?:the )?patient's /, '');
  let ageOk = ageContext;
  const lead = /^(?:(?:the )?patient )?(has|have|is) /.exec(b);
  if (lead) {
    if (lead[1] === 'is') ageOk = true;
    b = b.slice(lead[0].length);
  }
  b = b.replace(/^(?:an?|the) /, '');
  const both = b.startsWith('both ');
  if (both) b = b.slice('both '.length);
  if (both) return lab(b, true);
  return ecog(b) ?? kps(b) ?? lab(b, false) ?? (ageOk || /^(?:aged|age) /.test(b) ? age(b) : null);
}

interface Parsed {
  readonly expr: Expr;
  /** Clauses joined by "and" at sentence level (not "AST and ALT"). */
  readonly pieces: number;
}

/** Clauses joined by "and", every one matching a template. */
function conj(s: string, ageContext: boolean, depth = 0): Parsed | null {
  const c = clause(s, ageContext);
  if (c) return { expr: c, pieces: 1 };
  if (depth > 3) return null;
  for (const m of s.matchAll(/,? and /g)) {
    const at = m.index ?? 0;
    const left = conj(s.slice(0, at), ageContext, depth + 1);
    if (!left) continue;
    const right = conj(s.slice(at + m[0].length), ageContext, depth + 1);
    if (!right) continue;
    return {
      expr: { kind: 'all', args: [left.expr, right.expr] },
      pieces: left.pieces + right.pieces,
    };
  }
  return null;
}

/**
 * Words that may widen a disjunct's scope to the whole sentence, make it stricter than it reads
 * ("or at least 20 where required locally", "or meets the arm-specific modification"), or negate.
 */
const SCOPE =
  /\b(?:where|required|requirements?|locally|local|countr\w*|japan|korea|taiwan|china|region\w*|regulat\w*|laws?|jurisdictions?|arms?|cohorts?|parts?|modif\w*|specific|protocol|amend\w*|no|not|non|without|never|neither|nor|none|unless|except|excluding|absence|absent|lack\w*)\b/;

/** Whether text no template matches may stand as one side of "or". */
function openOk(t: string, parenthesized: boolean): boolean {
  if (t.length === 0 || t.length > 200 || /[;:?]/.test(t) || SCOPE.test(t)) return false;
  if (parenthesized) return !/[()]/.test(t);
  return !/[(),]/.test(t) && !/ and /.test(t);
}

const any = (a: Expr, b: Expr): Expr => ({ kind: 'any', args: [a, b] });

function sentence(q: string): Expr | null {
  const s = normalize(q);
  if (s.length === 0 || s.length > 300) return null;
  const ageContext = /^(?:the )?patient is /.test(s);
  const whole = conj(s, ageContext);
  if (whole) return whole.expr;

  // "A (or B)": the parenthesis bounds B.
  const p = /^(.+) \(or ([^()]+)\)$/.exec(s);
  if (p) {
    const a = conj(p[1] ?? '', ageContext);
    if (!a) return null;
    const b = a.pieces === 1 ? conj(p[2] ?? '', ageContext) : null;
    if (b && b.pieces === 1) return any(a.expr, b.expr);
    return openOk(p[2] ?? '', true) ? any(a.expr, OPEN) : null;
  }

  // "A, or B" / "A or B". Either side may be text no template matches, but only after a comma
  // ("ECOG of 0 or 1 with no decline" must not read as "ECOG 0, or 1 with no decline"), or when
  // the other side matches a template completely.
  for (const m of s.matchAll(/(,?) or /g)) {
    const comma = m[1] === ',';
    const at = m.index ?? 0;
    const leftText = s.slice(0, at);
    const rightText = s.slice(at + m[0].length);
    const a = conj(leftText, ageContext);
    const b = conj(rightText, ageContext);
    if (a && b) {
      if (a.pieces === 1 && b.pieces === 1) return any(a.expr, b.expr);
      continue;
    }
    if (a && comma && openOk(rightText, false)) return any(a.expr, OPEN);
    if (b && b.pieces === 1 && openOk(leftText, false)) return any(OPEN, b.expr);
  }
  return null;
}

// ---------- API ----------

/**
 * Settles one soft question by rules: APPLIES or DOES_NOT_APPLY when the sentence matches a
 * strict template and the facts decide it, otherwise null ("leave it to the model").
 * `factIds` are the facts the question lists; no other fact is ever read.
 */
export function settleSoftQuestion(
  question: string,
  factIds: readonly string[],
  facts: Facts,
  now: string,
): Verdict | null {
  const day = parseIsoDate(now);
  if (!day) return null;
  const expr = sentence(question);
  if (!expr) return null;
  const t = evaluate(expr, { facts, allowed: new Set(factIds), now: day });
  return t === true ? 'APPLIES' : t === false ? 'DOES_NOT_APPLY' : null;
}

/**
 * The verdicts rules can settle for questions with no verdict or an Unknown one (a model that
 * could not tell), keyed by qhash. A question
 * shared by several trials reads the union of the facts they list (as the judge does).
 */
export function settleQuestions(
  trials: readonly CriteriaProgram[],
  facts: Facts,
  verdicts: Verdicts,
  now: string,
): Readonly<Record<string, Verdict>> {
  const pending = new Map<string, { question: string; facts: Set<string> }>();
  for (const trial of trials) {
    for (const q of trial.soft) {
      // A cached Unknown (a model that couldn't tell) may still be settled by rules.
      if (Object.hasOwn(verdicts, q.qhash) && verdicts[q.qhash] !== 'UNKNOWN') continue;
      const entry = pending.get(q.qhash);
      if (entry) q.facts.forEach((f) => entry.facts.add(f));
      else pending.set(q.qhash, { question: q.question, facts: new Set(q.facts) });
    }
  }
  const out: Record<string, Verdict> = {};
  for (const [qhash, e] of pending) {
    const v = settleSoftQuestion(e.question, [...e.facts], facts, now);
    if (v !== null) out[qhash] = v;
  }
  return out;
}

/** `verdicts` plus every verdict rules can settle; only an Unknown verdict is ever replaced. */
export function settleVerdicts(
  trials: readonly CriteriaProgram[],
  facts: Facts,
  verdicts: Verdicts,
  now: string,
): Verdicts {
  return { ...verdicts, ...settleQuestions(trials, facts, verdicts, now) };
}
