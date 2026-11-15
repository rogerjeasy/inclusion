// Pathology Lens, rules half (REC-07): high-precision patterns that find trial-relevant facts in
// free-text reports and quote the exact words they relied on. They run first, on every device,
// with or without an on-device model; the model (notes/lens.ts) only adds what they miss.
// A pattern that is not sure says nothing: every value it returns still needs the patient's
// confirmation before it reaches the engine.
import type { Candidate, DocumentKind, FactSource } from '../facts';

/** A free-text document on the device: a FHIR DocumentReference, a report's text, or a paste. */
export interface NoteDoc {
  readonly text: string;
  readonly document: DocumentKind;
  readonly title?: string;
  readonly date?: string;
  readonly ref?: string;
}

interface Hit {
  readonly id: string;
  readonly value: Candidate['value'];
  readonly quote: string;
  readonly qualifier?: string;
}

type Rule = (text: string) => Hit[];

/** The matched text, as written in the report (the quote must be a verbatim substring). */
const quoteOf = (m: RegExpExecArray): string => m[0].trim();

function* matches(re: RegExp, text: string): Generator<RegExpExecArray> {
  const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  let m: RegExpExecArray | null;
  while ((m = g.exec(text)) !== null) {
    yield m;
    if (m[0].length === 0) g.lastIndex += 1;
  }
}

const NEG = /^(?:negative|neg|not detected|absent|no\b|not amplified|wild[- ]type)/i;
const POS = /^(?:positive|pos|detected|present|amplified|mutated|mutation detected)/i;

// HER2 by ASCO/CAP: IHC 0 negative, 1+ low, 2+ needs ISH (negative ⇒ low, positive ⇒ positive),
// 3+ positive. A bare 2+ without ISH stays unknown.
const her2: Rule = (text) => {
  const out: Hit[] = [];
  const ihc =
    /\bHER-?2(?:\/neu)?\b[^.\n]{0,40}?\b(?:IHC|immunohistochemistry)?[^.\n]{0,15}?(?:score\s*)?\b([0-3])\s*\+?(?=[\s,;.)]|$)/i;
  const ish =
    /\b(?:ISH|FISH|SISH|in situ hybridi[sz]ation)\b[^.\n]{0,40}?\b(negative|not amplified|non-?amplified|positive|amplified)\b/i;
  for (const m of matches(ihc, text)) {
    const score = Number(m[1]);
    if (score === 0)
      out.push({ id: 'her2_status', value: 'NEGATIVE', quote: quoteOf(m), qualifier: 'IHC 0' });
    if (score === 1)
      out.push({ id: 'her2_status', value: 'LOW', quote: quoteOf(m), qualifier: 'IHC 1+' });
    if (score === 3)
      out.push({ id: 'her2_status', value: 'POSITIVE', quote: quoteOf(m), qualifier: 'IHC 3+' });
    if (score === 2) {
      const after = text.slice(m.index, m.index + 200);
      const i = ish.exec(after);
      if (i) {
        const positive = /^(?:positive|amplified)$/i.test(i[1] ?? '');
        out.push({
          id: 'her2_status',
          value: positive ? 'POSITIVE' : 'LOW',
          quote: after.slice(0, (i.index ?? 0) + i[0].length).trim(),
          qualifier: positive ? 'IHC 2+/ISH-positive' : 'IHC 2+/ISH-negative',
        });
      }
    }
  }
  return out;
};

const percentOrWord = String.raw`(?:(\d{1,3})\s*%|(positive|negative|pos|neg)\b)`;

// ER: <1% negative, 1–10% "ER-low positive" (ASCO/CAP 2020), >10% positive.
const er: Rule = (text) => {
  const re = new RegExp(
    String.raw`\b(?:estrogen receptor|oestrogen receptor|ER)\b(?:\s*\(ER\))?[^.\n%]{0,30}?` +
      percentOrWord,
    'i',
  );
  const out: Hit[] = [];
  for (const m of matches(re, text)) {
    const pct = m[1] !== undefined ? Number(m[1]) : null;
    const word = m[2];
    let value: string | null = null;
    if (pct !== null && pct <= 100) value = pct < 1 ? 'NEGATIVE' : pct <= 10 ? 'LOW' : 'POSITIVE';
    else if (word) value = /^pos/i.test(word) ? 'POSITIVE' : 'NEGATIVE';
    if (value) out.push({ id: 'er_status', value, quote: quoteOf(m) });
  }
  return out;
};

const pr: Rule = (text) => {
  const re = new RegExp(
    String.raw`\b(?:progesterone receptor|PR|PgR)\b(?:\s*\((?:PR|PgR)\))?[^.\n%]{0,30}?` +
      percentOrWord,
    'i',
  );
  const out: Hit[] = [];
  for (const m of matches(re, text)) {
    const pct = m[1] !== undefined ? Number(m[1]) : null;
    const word = m[2];
    let value: string | null = null;
    if (pct !== null && pct <= 100) value = pct < 1 ? 'NEGATIVE' : 'POSITIVE';
    else if (word) value = /^pos/i.test(word) ? 'POSITIVE' : 'NEGATIVE';
    if (value) out.push({ id: 'pr_status', value, quote: quoteOf(m) });
  }
  return out;
};

const pdl1: Rule = (text) => {
  const re =
    /\bPD-?L1\b[^.\n]{0,40}?\b(?:TPS|tumou?r proportion score)\b[^.\n\d<]{0,15}(<\s*1|\d{1,3})\s*%/i;
  const out: Hit[] = [];
  for (const m of matches(re, text)) {
    const raw = (m[1] ?? '').replace(/\s/g, '');
    const value = raw.startsWith('<') ? 0 : Number(raw);
    if (Number.isInteger(value) && value >= 0 && value <= 100)
      out.push({ id: 'pdl1_tps_percent', value, quote: quoteOf(m) });
  }
  return out;
};

/** A gene with a positive or negative result written right after it. */
function geneResult(id: string, gene: string, positive: string, negative = 'NOT_DETECTED'): Rule {
  const re = new RegExp(
    String.raw`\b${gene}\b(?:\s+(?:gene|fusion|rearrangement|mutation|status|testing|analysis))*\s*[:\-–]?\s*((?:not\s+detected|negative|no\s+\w+\s+detected|wild[- ]type|absent|detected|positive|present|rearranged|mutated|mutation detected|amplified)\b)`,
    'i',
  );
  return (text) => {
    const out: Hit[] = [];
    for (const m of matches(re, text)) {
      const word = (m[1] ?? '').trim();
      const value = /not|negative|wild|absent|^no\b/i.test(word)
        ? negative
        : POS.test(word) || /rearranged/i.test(word)
          ? positive
          : null;
      if (value) out.push({ id, value, quote: quoteOf(m) });
    }
    return out;
  };
}

const egfr: Rule = (text) => {
  const out: Hit[] = [];
  const variants: [RegExp, string][] = [
    [/\bEGFR\b[^.\n]{0,40}?\bexon\s*19\s*(?:deletion|del)\b/i, 'EXON19_DEL'],
    [/\bEGFR\b[^.\n]{0,40}?\bL858R\b/i, 'L858R'],
    [/\bEGFR\b[^.\n]{0,40}?\bexon\s*20\s*(?:insertion|ins)\b/i, 'EXON20_INS'],
    [
      /\b(?:no\s+EGFR\s+mutations?\s+(?:was\s+|were\s+)?detected|EGFR\b[^.\n]{0,20}?\b(?:not detected|negative|wild[- ]type))/i,
      'NOT_DETECTED',
    ],
  ];
  for (const [re, value] of variants) {
    const m = re.exec(text);
    if (m) out.push({ id: 'egfr_status', value, quote: quoteOf(m) });
  }
  return out;
};

const kras: Rule = (text) => {
  const out: Hit[] = [];
  const pos = /\bKRAS\b[^.\n]{0,20}?\bG12C\b(?![^.\n]{0,20}\bnot detected)/i.exec(text);
  if (pos) out.push({ id: 'kras_g12c_status', value: 'DETECTED', quote: quoteOf(pos) });
  const neg = /\bKRAS\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b/i.exec(text);
  if (neg) out.push({ id: 'kras_g12c_status', value: 'NOT_DETECTED', quote: quoteOf(neg) });
  return out;
};

const braf: Rule = (text) => {
  const pos = /\bBRAF\b[^.\n]{0,20}?\bV600E\b(?![^.\n]{0,20}\bnot detected)/i.exec(text);
  const neg = /\bBRAF\b[^.\n]{0,30}?\b(?:not detected|negative|wild[- ]type)\b/i.exec(text);
  return [
    ...(pos ? [{ id: 'braf_v600e_status', value: 'DETECTED', quote: quoteOf(pos) }] : []),
    ...(neg ? [{ id: 'braf_v600e_status', value: 'NOT_DETECTED', quote: quoteOf(neg) }] : []),
  ];
};

const met: Rule = (text) => {
  const pos =
    /\bMET\b[^.\n]{0,20}?\bexon\s*14\s*(?:skipping)?(?:\s*(?:mutation|alteration))?\b(?![^.\n]{0,20}\bnot detected)/i.exec(
      text,
    );
  const neg = /\bMET\b(?:\s+exon\s*14)?[^.\n]{0,20}?\b(?:not detected|negative)\b/i.exec(text);
  return [
    ...(pos && !neg ? [{ id: 'met_exon14_status', value: 'DETECTED', quote: quoteOf(pos) }] : []),
    ...(neg ? [{ id: 'met_exon14_status', value: 'NOT_DETECTED', quote: quoteOf(neg) }] : []),
  ];
};

const brca: Rule = (text) => {
  const out: Hit[] = [];
  const pos =
    /\bgermline\b[^.\n]{0,40}?\b(BRCA[12])\b[^.\n]{0,30}?\b(?:pathogenic|mutation|variant)\b/i.exec(
      text,
    );
  if (pos && !/\b(?:no|negative|not)\b/i.test(pos[0]))
    out.push({ id: 'germline_brca', value: (pos[1] ?? '').toUpperCase(), quote: quoteOf(pos) });
  const neg =
    /\bgermline\b[^.\n]{0,40}?\bBRCA(?:1\/2|1 and 2)?\b[^.\n]{0,30}?\b(?:negative|no pathogenic|not detected)\b|\bno\s+(?:pathogenic\s+)?germline\s+BRCA[^.\n]{0,20}/i.exec(
      text,
    );
  if (neg) out.push({ id: 'germline_brca', value: 'NEGATIVE', quote: quoteOf(neg) });
  return out;
};

const histology: Rule = (text) => {
  const rules: [RegExp, string][] = [
    [
      /\binvasive\s+(?:ductal|duct)\s+carcinoma\b|\binvasive\s+carcinoma\s+of\s+no\s+special\s+type\b/i,
      'DUCTAL',
    ],
    [/\binvasive\s+lobular\s+carcinoma\b/i, 'LOBULAR'],
    [/\b(?:lung\s+)?adenocarcinoma(?:\s+of\s+the\s+lung)?\b/i, 'ADENOCARCINOMA'],
    [/\bsquamous\s+cell\s+carcinoma\b/i, 'SQUAMOUS'],
    [/\blarge\s+cell\s+carcinoma\b/i, 'LARGE_CELL'],
  ];
  const out: Hit[] = [];
  for (const [re, value] of rules) {
    const m = re.exec(text);
    if (m) out.push({ id: 'histology', value, quote: quoteOf(m) });
  }
  // Two different histologies in one report is ambiguous: say nothing.
  return new Set(out.map((h) => h.value)).size === 1 ? out.slice(0, 1) : [];
};

const ecog: Rule = (text) => {
  const re =
    /\bECOG(?:\s+performance\s+status)?(?:\s+(?:score|PS))?\s*(?:of|is|was|[:=])?\s*([0-4])\b/i;
  return [...matches(re, text)].map((m) => ({
    id: 'ecog',
    value: Number(m[1]),
    quote: quoteOf(m),
  }));
};

const lvef: Rule = (text) => {
  const re =
    /\b(?:LVEF|left ventricular ejection fraction|ejection fraction)\b[^.\n\d]{0,20}(\d{2})(?:\s*[-–]\s*\d{2})?\s*%/i;
  return [...matches(re, text)]
    .map((m) => ({ id: 'lvef_percent', value: Number(m[1]), quote: quoteOf(m) }))
    .filter((h) => h.value >= 10 && h.value <= 90);
};

const stage: Rule = (text) => {
  const re =
    /\b(?:clinical\s+|pathologic(?:al)?\s+)?stage\s*[:]?\s*(IV[ABC]?|III[ABC]|II[AB]?|I[AB]?)\b/i;
  const out: Hit[] = [];
  for (const m of matches(re, text)) {
    const raw = (m[1] ?? '').toUpperCase();
    const value = raw.startsWith('IV')
      ? 'IV'
      : raw.startsWith('III')
        ? raw
        : raw.startsWith('II')
          ? 'II'
          : 'I';
    if (value === 'III') continue; // III without A/B/C is ambiguous in facts-onc-1
    out.push({ id: 'stage', value, quote: quoteOf(m) });
  }
  return out;
};

const brain: Rule = (text) => {
  const none =
    /\bno\s+(?:evidence\s+of\s+)?(?:intracranial|brain)\s+metasta(?:sis|ses|tic disease)\b/i.exec(
      text,
    );
  if (none) return [{ id: 'brain_mets_status', value: 'NONE', quote: quoteOf(none) }];
  // "New" or "enlarging" lesions mean active disease; "treated … stable" with nothing new is stable.
  const active =
    /\b(?:new|enlarging|progressing|untreated)\b[^.\n]{0,30}?\b(?:intracranial|brain|cerebral)\s+(?:metasta\w*|lesions?)\b/i.exec(
      text,
    );
  const noNew = /\bno new (?:intracranial )?lesions?\b/i.test(text);
  if (active && !/\bno\s+new\b/i.test(active[0]) && !noNew) {
    return [{ id: 'brain_mets_status', value: 'ACTIVE', quote: quoteOf(active) }];
  }
  const stable = /\btreated\b[^.\n]{0,40}?\bmetasta\w*[^.\n]{0,40}?\bstable\b/i.exec(text);
  return stable
    ? [{ id: 'brain_mets_status', value: 'TREATED_STABLE', quote: quoteOf(stable) }]
    : [];
};

// RECIST measurable disease, as radiology reports state it. "Non-measurable" and "no measurable"
// are checked first so they are never read as measurable.
const measurable: Rule = (text) => {
  const no =
    /\b(?:no|non-?)\s*measurable\s+disease\b|\bnon-?measurable\b|\bevaluable(?:,| but) not measurable\b/i.exec(
      text,
    );
  if (no) return [{ id: 'measurable_disease', value: false, quote: quoteOf(no) }];
  const yes =
    /\bmeasurable disease\b(?:\s+(?:per|by)\s+RECIST(?:\s*(?:v(?:ersion)?\s*)?1\.1)?)?|\btarget lesions?\b(?:\s+per\s+RECIST(?:\s*1\.1)?)?/i.exec(
      text,
    );
  return yes ? [{ id: 'measurable_disease', value: true, quote: quoteOf(yes) }] : [];
};

const RULES: readonly Rule[] = [
  measurable,
  her2,
  er,
  pr,
  pdl1,
  egfr,
  geneResult('alk_status', 'ALK', 'REARRANGED'),
  geneResult('ros1_status', 'ROS1', 'REARRANGED'),
  geneResult('ret_status', 'RET', 'REARRANGED'),
  geneResult('ntrk_status', 'NTRK[123]?', 'REARRANGED'),
  geneResult('esr1_status', 'ESR1', 'MUTATED'),
  geneResult('pik3ca_status', 'PIK3CA', 'MUTATED'),
  kras,
  braf,
  met,
  brca,
  histology,
  ecog,
  lvef,
  stage,
  brain,
];

/**
 * Reads one document with the rules. When two passages give one fact different values, both are
 * returned: the forge keeps the newest and shows the other as a contradiction (REC-10).
 */
export function readNote(doc: NoteDoc): Candidate[] {
  const source = (quote: string): FactSource => ({
    document: doc.document,
    quote,
    ...(doc.title !== undefined && { title: doc.title }),
    ...(doc.date !== undefined && { date: doc.date }),
    ...(doc.ref !== undefined && { ref: doc.ref }),
  });
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const rule of RULES) {
    for (const h of rule(doc.text)) {
      if (!doc.text.includes(h.quote)) continue; // the quote is always verbatim
      const key = `${h.id}=${JSON.stringify(h.value)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        id: h.id,
        value: h.value,
        method: 'DETERMINISTIC',
        source: source(h.quote),
        ...(h.qualifier !== undefined && { qualifier: h.qualifier }),
        ...(doc.date !== undefined && isLabLike(h.id) && { observedAt: doc.date }),
      });
    }
  }
  return out;
}

/** Facts with a freshness limit need the date they were measured. */
const isLabLike = (id: string): boolean => id === 'ecog' || id === 'lvef_percent';

export { NEG as NEGATIVE_WORD };
