// Runs every shared conformance vector (OPS-04). The Kotlin and Swift engines run the same files.
import { loadVectors } from '@inclusion/conformance';
import { runVector, SUBSET_KEYS } from '@/test/conformance';

const vectors = loadVectors();

describe('conformance-1 vectors', () => {
  it('has vectors to run', () => {
    expect(vectors.length).toBeGreaterThan(0);
  });

  describe.each(vectors.map((v) => [v.id, v] as const))('%s', (_id, vector) => {
    const actual = runVector(vector);
    for (const [key, expected] of Object.entries(vector.expect)) {
      it(key, () => {
        if (key === 'summaryMaxTokens') {
          expect(actual.summaryTokens as number).toBeLessThanOrEqual(expected as number);
        } else if (SUBSET_KEYS.has(key)) {
          expect(actual[key]).toMatchObject(expected as object);
        } else {
          expect(actual[key]).toEqual(expected);
        }
      });
    }
  });
});
