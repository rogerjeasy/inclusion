// Plain-text matching for small, local lists (FAQ). Pure, so it is unit-tested.

/** Lower case, without accents, so "Hôpital" matches "hopital". */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** True when every word of the query appears somewhere in the text. An empty query matches all. */
export function matchesAll(text: string, query: string): boolean {
  const hay = fold(text);
  return fold(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}
