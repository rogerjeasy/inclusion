import { describe, expect, it } from 'vitest';
import { locateQuote, normalizeToken, readingOrder, type OcrWord } from './locate';

/** Lays words out on lines of a page: [line, x, text]. */
const page = (...items: [number, number, string][]): OcrWord[] =>
  items.map(([line, x, text]) => ({
    text,
    box: { x, y: line * 40, w: text.length * 10, h: 30 },
  }));

const REPORT = page(
  [0, 0, 'Surgical'],
  [0, 100, 'pathology'],
  [0, 220, 'report'],
  [1, 0, 'HER2'],
  [1, 60, '(IHC):'],
  [1, 140, '1+'],
  [1, 180, '(low).'],
  [2, 0, 'ER'],
  [2, 40, 'negative'],
  [2, 140, '(<1%).'],
);

describe('locating a quote on a report photo (REC-08)', () => {
  it('finds the quote and returns one box per line', () => {
    expect(locateQuote(REPORT, 'HER2 (IHC): 1+')).toEqual([{ x: 0, y: 40, w: 160, h: 30 }]);
  });

  it('spans lines when the quote does', () => {
    const boxes = locateQuote(REPORT, '1+ (low). ER negative');
    expect(boxes).toHaveLength(2);
    expect(boxes?.[1]).toMatchObject({ x: 0, y: 80 });
  });

  it('tolerates one OCR slip in a longer word, and words read in any order on the page', () => {
    const shuffled = [...REPORT].reverse();
    const noisy = shuffled.map((w) => (w.text === 'negative' ? { ...w, text: 'negatlve' } : w));
    expect(locateQuote(noisy, 'ER negative (<1%)')).toEqual([{ x: 0, y: 80, w: 200, h: 30 }]);
  });

  it('never accepts a different number', () => {
    expect(locateQuote(REPORT, 'HER2 (IHC): 2+')).toBeNull();
    expect(locateQuote(REPORT, 'ER negative (<5%)')).toBeNull();
  });

  it('says nothing for a phrase that is not on the page', () => {
    expect(locateQuote(REPORT, 'PD-L1 TPS 60%')).toBeNull();
    expect(locateQuote([], 'HER2 1+')).toBeNull();
    expect(locateQuote(REPORT, '   ')).toBeNull();
  });

  it('normalizes tokens and orders words by line', () => {
    expect(normalizeToken('(IHC):')).toBe('ihc');
    expect(normalizeToken('Négative,')).toBe('negative');
    expect(normalizeToken('(<1%).')).toBe('<1%');
    expect(
      readingOrder([...REPORT].reverse())
        .map((w) => w.text)
        .slice(0, 3),
    ).toEqual(['Surgical', 'pathology', 'report']);
  });
});
