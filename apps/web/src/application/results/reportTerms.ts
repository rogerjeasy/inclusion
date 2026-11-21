// Report words for the plain-language glossary (RBC-04): the terms radiology and pathology reports
// use, added to the bundled trial glossary. Same rules as the glossary: English patterns, fixed
// explanations reviewed for a grade 6–8 reading level in all five catalogs (resultsGlossary.terms),
// no model and no network. Shared with Android and iOS through packages/conformance/results.
import { GLOSSARY_PATTERNS, GLOSSARY_TERMS, type GlossaryTerm } from '../glossary';

export const REPORT_TERMS = [
  'nodule',
  'lesion',
  'mass',
  'lymphNode',
  'effusion',
  'sclerotic',
  'lytic',
  'enhancing',
  'opacity',
  'characterize',
  'impression',
  'comparison',
  'intracranial',
  'lobe',
] as const;

export type ReportTerm = (typeof REPORT_TERMS)[number];

export const REPORT_PATTERNS: Readonly<Record<ReportTerm, readonly RegExp[]>> = {
  nodule: [/\bnodules?\b/i],
  lesion: [/\blesions?\b/i],
  mass: [/\bmass(?:es)?\b/i],
  lymphNode: [/\blymph nodes?\b/i, /\blymphadenopathy\b/i],
  effusion: [/\beffusions?\b/i],
  sclerotic: [/\bsclerotic\b/i, /\bblastic\b/i],
  lytic: [/\blytic\b/i],
  enhancing: [/\benhanc(?:ing|ement)\b/i],
  opacity: [/\bopacit(?:y|ies)\b/i, /\bground[- ]glass\b/i],
  characterize: [/\bcharacteri[sz]e\b/i],
  impression: [/\bimpression\b/i],
  comparison: [/\bcomparison\b/i],
  intracranial: [/\bintracranial\b/i],
  lobe: [/\b(?:upper|middle|lower) lobe\b/i],
};

export type ResultTermRef = { readonly glossary: GlossaryTerm } | { readonly report: ReportTerm };

export interface TermSegment {
  readonly text: string;
  readonly term?: ResultTermRef;
}

interface Hit {
  readonly start: number;
  readonly end: number;
  readonly key: string;
  readonly term: ResultTermRef;
}

const ALL: readonly { key: string; term: ResultTermRef; patterns: readonly RegExp[] }[] = [
  ...GLOSSARY_TERMS.map((g) => ({
    key: `g:${g}`,
    term: { glossary: g },
    patterns: GLOSSARY_PATTERNS[g],
  })),
  ...REPORT_TERMS.map((r) => ({
    key: `r:${r}`,
    term: { report: r },
    patterns: REPORT_PATTERNS[r],
  })),
];

/**
 * Splits a report sentence into plain runs and terms (trial glossary first, then report words).
 * Matches never overlap; at one place the longest wins; each term is marked once per text.
 */
export function reportSegments(text: string): TermSegment[] {
  if (text.length === 0) return [];
  const hits: Hit[] = [];
  for (const t of ALL)
    for (const re of t.patterns) {
      const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
      for (const m of text.matchAll(g))
        if (m[0].length > 0 && m.index !== undefined)
          hits.push({ start: m.index, end: m.index + m[0].length, key: t.key, term: t.term });
    }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const seen = new Set<string>();
  const out: TermSegment[] = [];
  let at = 0;
  for (const h of hits) {
    if (h.start < at || seen.has(h.key)) continue;
    if (h.start > at) out.push({ text: text.slice(at, h.start) });
    out.push({ text: text.slice(h.start, h.end), term: h.term });
    seen.add(h.key);
    at = h.end;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** The distinct terms several sentences mention, in order of first appearance. */
export function reportTermsIn(sentences: readonly string[]): ResultTermRef[] {
  const seen = new Set<string>();
  const out: ResultTermRef[] = [];
  for (const s of sentences)
    for (const seg of reportSegments(s)) {
      if (!seg.term) continue;
      const k = 'glossary' in seg.term ? `g:${seg.term.glossary}` : `r:${seg.term.report}`;
      if (!seen.has(k)) {
        seen.add(k);
        out.push(seg.term);
      }
    }
  return out;
}
