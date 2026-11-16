// Plain-language glossary (UX-03). Registry text is in English, so terms are found with English
// patterns; each term's name and explanation are translated in the catalogs (glossary.terms.<id>).
// Pure and deterministic: no model and no network. The explanations are fixed text reviewed for a
// grade 6–8 reading level, so nothing here can invent medical content at runtime.

/** Every term, in the order the glossary page lists them by default. */
export const GLOSSARY_TERMS = [
  'ecog',
  'karnofsky',
  'recist',
  'measurable',
  'ihc',
  'ish',
  'her2',
  'her2Low',
  'hormoneReceptor',
  'tripleNegative',
  'pdl1',
  'checkpoint',
  'egfr',
  'alk',
  'kras',
  'brca',
  'mutation',
  'ctdna',
  'metastatic',
  'brainMets',
  'lineOfTherapy',
  'adc',
  'tki',
  'cdk46',
  'endocrine',
  'adjuvant',
  'neoadjuvant',
  'washout',
  'histology',
  'biopsy',
  'lvef',
  'qtc',
  'anc',
  'platelets',
  'hemoglobin',
  'kidney',
  'liver',
  'bilirubin',
  'uln',
  'randomized',
  'placebo',
  'consent',
] as const;

export type GlossaryTerm = (typeof GLOSSARY_TERMS)[number];

/**
 * English patterns per term. Case matters where an abbreviation collides with a word or another
 * term (EGFR the gene vs eGFR the kidney test, ALT the liver enzyme vs "alternative").
 */
export const GLOSSARY_PATTERNS: Readonly<Record<GlossaryTerm, readonly RegExp[]>> = {
  ecog: [/\bECOG\b/, /\bperformance status\b/i],
  karnofsky: [/\bKarnofsky\b/i, /\bKPS\b/],
  recist: [/\bRECIST\b/],
  measurable: [/\bmeasurable disease\b/i, /\bmeasurable lesions?\b/i],
  ihc: [/\bIHC\b/, /\bimmunohistochemistry\b/i],
  ish: [/\bF?ISH\b/, /\bin situ hybridi[sz]ation\b/i],
  her2: [/\bHER-?2\b/, /\bERBB2\b/],
  her2Low: [/\bHER-?2[- ]low\b/i],
  hormoneReceptor: [
    /\bhormone[- ]receptor\b/i,
    /\b(?:estrogen|oestrogen|progesterone) receptor\b/i,
    /\bHR[+-](?=\s|,|\)|\/|$)/,
    /\bHR-(?:positive|negative)\b/i,
  ],
  tripleNegative: [/\btriple[- ]negative\b/i, /\bTNBC\b/],
  pdl1: [/\bPD-?L1\b/],
  checkpoint: [
    /\b(?:immune )?checkpoint inhibitors?\b/i,
    /\bPD-?1\b/,
    /\bimmunotherap(?:y|ies)\b/i,
  ],
  egfr: [/\bEGFR\b/],
  alk: [/\bALK\b/],
  kras: [/\bKRAS\b/],
  brca: [/\bBRCA[12]?\b/],
  mutation: [/\bmutations?\b/i, /\bmutated\b/i, /\bmutant\b/i],
  ctdna: [/\bctDNA\b/i, /\bliquid biops(?:y|ies)\b/i, /\bcirculating tumou?r DNA\b/i],
  metastatic: [/\bmetasta(?:tic|sis|ses|sized|sised)\b/i],
  brainMets: [/\b(?:brain|CNS) metasta(?:sis|ses)\b/i, /\bCNS\b/],
  lineOfTherapy: [
    /\blines? of (?:prior )?(?:systemic )?(?:therapy|treatment)\b/i,
    /\bprior lines?\b/i,
  ],
  adc: [/\bantibody[- ]drug conjugates?\b/i, /\bADCs?\b/],
  tki: [/\btyrosine kinase inhibitors?\b/i, /\bTKIs?\b/],
  cdk46: [/\bCDK ?4\/6(?: inhibitors?)?\b/i],
  endocrine: [
    /\bendocrine therap(?:y|ies)\b/i,
    /\bhormon(?:e|al) therap(?:y|ies)\b/i,
    /\baromatase inhibitors?\b/i,
  ],
  adjuvant: [/\badjuvant\b/i],
  neoadjuvant: [/\bneo-?adjuvant\b/i],
  washout: [/\bwashout\b/i, /\bwash-out\b/i],
  histology: [/\b(?:histo|cyto)logic(?:al)?ly\b/i, /\bhistology\b/i],
  biopsy: [/\bbiops(?:y|ies)\b/i],
  lvef: [/\bLVEF\b/, /\b(?:left ventricular )?ejection fraction\b/i],
  qtc: [/\bQTc[FB]?\b/, /\bQT interval\b/i],
  anc: [/\bANC\b/, /\babsolute neutrophil count\b/i, /\bneutrophils?\b/i],
  platelets: [/\bplatelets?(?: count)?\b/i],
  hemoglobin: [/\bha?emoglobin\b/i, /\bHgb\b/, /\bHb\b/],
  kidney: [/\bcreatinine(?: clearance)?\b/i, /\bCrCl\b/, /\beGFR\b/],
  liver: [/\bAST\b/, /\bALT\b/, /\b(?:transaminases?|aminotransferase)\b/i],
  bilirubin: [/\bbilirubin\b/i],
  uln: [/\bULN\b/, /\bupper limit of normal\b/i],
  randomized: [/\brandomi[sz](?:ed|ation)\b/i],
  placebo: [/\bplacebo\b/i],
  consent: [/\binformed consent\b/i],
};

export interface GlossarySegment {
  readonly text: string;
  /** Set when this segment is a glossary term. */
  readonly term?: GlossaryTerm;
}

interface Hit {
  readonly start: number;
  readonly end: number;
  readonly term: GlossaryTerm;
}

const MAX_TEXT = 20_000;

function hits(text: string): Hit[] {
  const out: Hit[] = [];
  for (const term of GLOSSARY_TERMS) {
    for (const re of GLOSSARY_PATTERNS[term]) {
      const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
      for (const m of text.matchAll(g)) {
        if (m[0].length === 0 || m.index === undefined) continue;
        out.push({ start: m.index, end: m.index + m[0].length, term });
      }
    }
  }
  // Earliest first; at the same place the longest wins ("HER2-low" over "HER2").
  return out.sort((a, b) => a.start - b.start || b.end - a.end);
}

/**
 * Splits text into plain runs and glossary terms. Matches never overlap, and each term is marked
 * only the first time it appears (later mentions stay plain, so a paragraph isn't a wall of links).
 */
export function glossarySegments(text: string): GlossarySegment[] {
  if (text.length === 0) return [];
  const source = text.slice(0, MAX_TEXT);
  const seen = new Set<GlossaryTerm>();
  const out: GlossarySegment[] = [];
  let at = 0;
  for (const h of hits(source)) {
    if (h.start < at || seen.has(h.term)) continue;
    if (h.start > at) out.push({ text: source.slice(at, h.start) });
    out.push({ text: source.slice(h.start, h.end), term: h.term });
    seen.add(h.term);
    at = h.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** The distinct terms a text mentions, in order of first appearance. */
export function termsIn(text: string): GlossaryTerm[] {
  return glossarySegments(text).flatMap((s) => (s.term ? [s.term] : []));
}

export const isGlossaryTerm = (id: string): id is GlossaryTerm =>
  (GLOSSARY_TERMS as readonly string[]).includes(id);
