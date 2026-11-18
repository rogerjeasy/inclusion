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
// 3+ positive. A bare 2+ without ISH stays unknown. An IHC score is a single digit with a "+", or
// a digit right after "IHC"/"score"; never a FISH ratio or copy number ("ratio 1.3", "3.1 signals").
const NOT_IHC = /\b(?:ratio|copy|copies|CEP17|signals?|average)\b/i;
/** A sentence gap that may cross the dot of a decimal number ("ratio 1.3") but not a full stop. */
const GAP = String.raw`(?:[^.\n]|\.(?=\d))`;
const her2: Rule = (text) => {
  const out: Hit[] = [];
  const ihcPlus = /\bHER-?2(?:\/neu)?\b([^.\n]{0,40}?)\b([0-3])\s*\+/i;
  const ihcWord =
    /\bHER-?2(?:\/neu)?\b([^.\n]{0,55}?)\b(?:IHC|immunohistochemistry)\b\)?(?:\s+score)?\s*[:=]?\s*([0-3])(?![\d+]|\.\d)/i;
  const ish = new RegExp(
    String.raw`\b(?:ISH|FISH|SISH|in situ hybridi[sz]ation)\b${GAP}{0,100}?\b(negative|not amplified|non-?amplified|positive|amplified)\b`,
    'i',
  );
  const scores = [...matches(ihcPlus, text), ...matches(ihcWord, text)]
    .filter((m) => !NOT_IHC.test(m[1] ?? ''))
    .sort((a, b) => a.index - b.index);
  for (const m of scores) {
    const score = Number(m[2]);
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

/** A receptor result: an optional comparator and a percent, or a word. */
const receptorValue = String.raw`(?:(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%|(positive|negative|pos|neg)\b)`;

/**
 * "ER" and "PR" are also the emergency room and a partial response. After the bare abbreviation
 * only receptor words may stand before the result ("ER 85%", "PR: negative", "ER (SP1) 90%");
 * "PR, with a 40% decrease" or "the ER with dyspnea; SpO2 88%" are not receptor results.
 */
const RECEPTOR_GAP =
  /^(?:[\s:=(),/-]|\b(?:status|expression|staining|nuclear|IHC|by|is|was|score|clone|SP1|1D5|6F11|EP1|PgR636|16)\b)*$/i;

interface Receptor {
  readonly comparator: string | undefined;
  readonly pct: number | null;
  readonly word: string | undefined;
}

function receptorMatches(names: string, abbreviations: RegExp, text: string) {
  const re = new RegExp(String.raw`\b(${names})\b([^.\n%<>≤≥]{0,30}?)` + receptorValue, 'i');
  const out: { m: RegExpExecArray; r: Receptor }[] = [];
  for (const m of matches(re, text)) {
    const name = m[1] ?? '';
    if (abbreviations.test(name) && !RECEPTOR_GAP.test(m[2] ?? '')) continue;
    out.push({
      m,
      r: {
        comparator: m[3],
        pct: m[4] !== undefined ? Number(m[4]) : null,
        word: m[5],
      },
    });
  }
  return out;
}

const below = (c: string | undefined) => c === '<' || c === '<=' || c === '≤';
const above = (c: string | undefined) => c === '>' || c === '>=' || c === '≥';

// ER: <1% negative, 1–10% "ER-low positive" (ASCO/CAP 2020), >10% positive. A bound that
// straddles a cut-off ("<5%", ">=10%") says nothing.
const er: Rule = (text) => {
  const out: Hit[] = [];
  const low =
    /\b(?:ER|estrogen receptor|oestrogen receptor)[- ]low(?:\s+positive)?\b(?:\s*\(\s*\d{1,2}\s*%\s*\))?/i;
  const l = low.exec(text);
  if (l) out.push({ id: 'er_status', value: 'LOW', quote: quoteOf(l) });
  for (const { m, r } of receptorMatches(
    'estrogen receptor|oestrogen receptor|ER',
    /^ER$/i,
    text,
  )) {
    if (l && m.index >= l.index && m.index < l.index + l[0].length) continue;
    let value: string | null = null;
    if (r.pct !== null && r.pct <= 100) {
      if (below(r.comparator)) value = r.pct <= 1 ? 'NEGATIVE' : null;
      // ">10%" is positive; ">=10%" or ">5%" straddles the 10% cut-off.
      else if (above(r.comparator))
        value = r.pct > 10 || (r.pct === 10 && r.comparator === '>') ? 'POSITIVE' : null;
      else value = r.pct < 1 ? 'NEGATIVE' : r.pct <= 10 ? 'LOW' : 'POSITIVE';
    } else if (r.word) value = /^pos/i.test(r.word) ? 'POSITIVE' : 'NEGATIVE';
    if (value) out.push({ id: 'er_status', value, quote: quoteOf(m) });
  }
  return out;
};

// PR: <1% negative, 1% or more positive.
const pr: Rule = (text) => {
  const out: Hit[] = [];
  for (const { m, r } of receptorMatches('progesterone receptor|PR|PgR', /^(?:PR|PgR)$/i, text)) {
    let value: string | null = null;
    if (r.pct !== null && r.pct <= 100) {
      if (below(r.comparator)) value = r.pct <= 1 ? 'NEGATIVE' : null;
      else if (above(r.comparator)) value = r.pct >= 1 ? 'POSITIVE' : null;
      else value = r.pct < 1 ? 'NEGATIVE' : 'POSITIVE';
    } else if (r.word) value = /^pos/i.test(r.word) ? 'POSITIVE' : 'NEGATIVE';
    if (value) out.push({ id: 'pr_status', value, quote: quoteOf(m) });
  }
  return out;
};

// PD-L1 TPS as a number. "<1%" is recorded as 0; any other bound ("TPS >=50%", "<50%") is not an
// exact value, so it says nothing.
const pdl1: Rule = (text) => {
  const re =
    /\bPD-?L1\b[^.\n]{0,40}?\b(?:TPS|tumou?r proportion score)\b[^.\n\d<>≤≥]{0,15}(<=|>=|<|>|≤|≥)?\s*(\d{1,3})\s*%/i;
  const out: Hit[] = [];
  for (const m of matches(re, text)) {
    const comparator = m[1];
    const n = Number(m[2]);
    const value = comparator === undefined ? n : comparator === '<' && n === 1 ? 0 : null;
    if (value !== null && Number.isInteger(value) && value >= 0 && value <= 100)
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
