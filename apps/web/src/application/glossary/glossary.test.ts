import { GLOSSARY_TERMS, glossarySegments, isGlossaryTerm, termsIn } from './glossary';

const marked = (text: string) =>
  glossarySegments(text)
    .filter((s) => s.term)
    .map((s) => `${s.term}:${s.text}`);

describe('glossarySegments', () => {
  it('keeps the text intact, piece by piece', () => {
    const text = 'ECOG performance status 0-1 and measurable disease per RECIST 1.1.';
    expect(
      glossarySegments(text)
        .map((s) => s.text)
        .join(''),
    ).toBe(text);
  });

  it('marks known terms', () => {
    expect(marked('ECOG 0-1; measurable disease per RECIST 1.1')).toEqual([
      'ecog:ECOG',
      'measurable:measurable disease',
      'recist:RECIST',
    ]);
  });

  it('prefers the longest term at the same place', () => {
    expect(marked('HER2-low (IHC 1+) breast cancer')).toEqual(['her2Low:HER2-low', 'ihc:IHC']);
    expect(marked('Known brain metastases are excluded')).toEqual(['brainMets:brain metastases']);
  });

  it('marks each term once per text', () => {
    expect(marked('Prior ADC. No ADC within 28 days.')).toEqual(['adc:ADC']);
  });

  it('tells the EGFR gene from the eGFR kidney test', () => {
    expect(marked('EGFR exon 19 deletion')).toEqual(['egfr:EGFR']);
    expect(marked('eGFR ≥ 30 mL/min')).toEqual(['kidney:eGFR']);
  });

  it('does not match inside other words', () => {
    expect(marked('neoadjuvant chemotherapy')).toEqual(['neoadjuvant:neoadjuvant']);
    expect(marked('ALTernative salt; the alkaline phosphatase')).toEqual([]);
  });

  it('returns nothing for empty text', () => {
    expect(glossarySegments('')).toEqual([]);
  });
});

describe('termsIn and isGlossaryTerm', () => {
  it('lists distinct terms in order', () => {
    expect(termsIn('Randomized, placebo-controlled; randomized 2:1')).toEqual([
      'randomized',
      'placebo',
    ]);
  });

  it('knows every term', () => {
    for (const id of GLOSSARY_TERMS) expect(isGlossaryTerm(id)).toBe(true);
    expect(isGlossaryTerm('nope')).toBe(false);
  });
});
