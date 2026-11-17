// Small decisions behind the public site's pictures. Pure, so they are unit-tested (AGENTS.md §4.5).

/** Bar heights (out of 40) for counts: the tallest bar is 38, a non-zero count at least 4. */
export function barHeights(counts: readonly number[]): number[] {
  const max = Math.max(0, ...counts);
  return counts.map((c) => (max === 0 || c === 0 ? 0 : Math.max(4, Math.round((c / max) * 38))));
}

/** The registry page of a trial on ClinicalTrials.gov. */
export const registryUrl = (nctId: string): string =>
  `https://clinicaltrials.gov/study/${encodeURIComponent(nctId)}`;
