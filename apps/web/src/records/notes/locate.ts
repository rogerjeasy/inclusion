// Report Snap (REC-08): where on the photo the model's quote is. Gemini Nano reads the photo and
// returns each fact with the exact words it relied on, but it gives no reliable positions. So the
// words are located deterministically: the browser's own on-device text detector returns each word
// on the page with its box, and this matches the quote against those words, in reading order,
// tolerating the small slips OCR makes. Nothing here is a model; the same input gives the same box.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** One word the on-device text detector found, with its box in image pixels. */
export interface OcrWord {
  readonly text: string;
  readonly box: Box;
}

/** Lower case, letters and digits only, with the few symbols reports rely on ("1+", "<1%"). */
export function normalizeToken(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+<>%]/gu, '');
}

const tokens = (s: string): string[] => s.split(/\s+/).map(normalizeToken).filter(Boolean);

/** Edit distance, capped: OCR slips are small. */
function distance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        (prev[j] as number) + 1,
        (cur[j - 1] as number) + 1,
        (prev[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length] as number;
}

/** Whether an OCR token reads as a quote token: exact, or one slip in a longer word. */
function same(ocr: string, quote: string): boolean {
  if (ocr === quote) return true;
  if (quote.length < 4 || /\d/.test(quote)) return false; // numbers and short words must be exact
  return distance(ocr, quote, 1) <= 1;
}

/** Words in reading order: by line (vertical overlap), then left to right. */
export function readingOrder(words: readonly OcrWord[]): OcrWord[] {
  const sorted = [...words].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const lines: OcrWord[][] = [];
  for (const w of sorted) {
    const mid = w.box.y + w.box.h / 2;
    const line = lines.find((l) => {
      const f = l[0] as OcrWord;
      return mid >= f.box.y && mid <= f.box.y + f.box.h;
    });
    if (line) line.push(w);
    else lines.push([w]);
  }
  return lines.flatMap((l) => l.sort((a, b) => a.box.x - b.box.x));
}

/** One box per line of the matched words. */
function lineBoxes(words: readonly OcrWord[]): Box[] {
  const lines: OcrWord[][] = [];
  for (const w of words) {
    const last = lines[lines.length - 1];
    const f = last?.[0];
    const mid = w.box.y + w.box.h / 2;
    if (last && f && mid >= f.box.y && mid <= f.box.y + f.box.h) last.push(w);
    else lines.push([w]);
  }
  return lines.map((l) => {
    const x = Math.min(...l.map((w) => w.box.x));
    const y = Math.min(...l.map((w) => w.box.y));
    const r = Math.max(...l.map((w) => w.box.x + w.box.w));
    const b = Math.max(...l.map((w) => w.box.y + w.box.h));
    return { x, y, w: r - x, h: b - y };
  });
}

/**
 * The boxes of the quote on the photo, or null when it is not there. A match needs at least 80% of
 * the quote's words, in order, inside a run no longer than the quote plus two words; every number
 * in the quote must be read exactly.
 */
export function locateQuote(words: readonly OcrWord[], quote: string): Box[] | null {
  const q = tokens(quote);
  if (q.length === 0) return null;
  const ordered = readingOrder(words)
    .map((w) => ({ w, t: normalizeToken(w.text) }))
    .filter((x) => x.t !== '');
  const need = Math.max(1, Math.ceil(q.length * 0.8));
  let best: { score: number; from: number; to: number } | null = null;
  for (let start = 0; start < ordered.length; start++) {
    if (!same((ordered[start] as { t: string }).t, q[0] as string) && q.length > 1) {
      // A run may also start at the quote's second word (the first one misread).
      if (!same((ordered[start] as { t: string }).t, q[1] as string)) continue;
    }
    let qi = 0;
    let matched = 0;
    let numbersOk = true;
    let end = start;
    for (let i = start; i < ordered.length && i - start < q.length + 2 && qi < q.length; i++) {
      const t = (ordered[i] as { t: string }).t;
      // Skip quote words the OCR missed, up to the end of the quote.
      let k = qi;
      while (k < q.length && !same(t, q[k] as string)) k++;
      if (k < q.length) {
        for (let m = qi; m < k; m++) if (/\d/.test(q[m] as string)) numbersOk = false;
        matched++;
        qi = k + 1;
        end = i;
      }
    }
    for (let m = qi; m < q.length; m++) if (/\d/.test(q[m] as string)) numbersOk = false;
    if (matched >= need && numbersOk && (!best || matched > best.score))
      best = { score: matched, from: start, to: end };
  }
  if (!best) return null;
  return lineBoxes(ordered.slice(best.from, best.to + 1).map((x) => x.w));
}

/**
 * Splits a detected line into words with boxes in proportion to their length (a detector may
 * return whole lines). Good enough to box a phrase within the line.
 */
export function splitLine(text: string, box: Box): OcrWord[] {
  const parts = text.split(/(\s+)/);
  const total = Math.max(1, text.length);
  const out: OcrWord[] = [];
  let at = 0;
  for (const p of parts) {
    if (p !== '' && !/^\s+$/.test(p))
      out.push({
        text: p,
        box: { x: box.x + (at / total) * box.w, y: box.y, w: (p.length / total) * box.w, h: box.h },
      });
    at += p.length;
  }
  return out;
}
