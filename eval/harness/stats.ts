// Small, exact statistics for the scorers. Browser-safe.

/** `num / den`, or null when there is nothing to divide (never a made-up 0 or 1). */
export function rate(num: number, den: number): number | null {
  return den > 0 ? num / den : null;
}

/**
 * Wilson score interval for a proportion (95% by default). Honest with small n: 0 errors in 140
 * items is "at most ~2.7%", not "0%".
 */
export function wilson(successes: number, n: number, z = 1.96): [number, number] | null {
  if (n <= 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const centre = p + z2 / (2 * n);
  const margin = z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  const den = 1 + z2 / n;
  const r = (x: number): number => Math.round(x * 10_000) / 10_000;
  return [r(Math.max(0, (centre - margin) / den)), r(Math.min(1, (centre + margin) / den))];
}

/** Rounds to 4 decimals so result files stay readable and diffs stay stable. */
export function round4(x: number | null): number | null {
  return x === null ? null : Math.round(x * 10_000) / 10_000;
}

/** A tally keyed by string. */
export function tally<T extends string>(items: readonly T[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of items) out[i] = (out[i] ?? 0) + 1;
  return out;
}

export function median(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1
    ? (s[mid] as number)
    : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
}
