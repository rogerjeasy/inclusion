// conformance-1: shared vectors and fixtures that keep the TypeScript, Kotlin and Swift engines
// identical (ADR-02, OPS-04). Each platform's runner loads these files and checks every
// expectation present in a vector.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const vectorsDir = join(here, '..', 'vectors');
export const fixturesDir = join(here, '..', 'fixtures');

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

export type VectorReply =
  | { readonly kind: 'TEXT'; readonly text: string }
  | { readonly kind: 'TOOL'; readonly args: Json }
  | { readonly kind: 'ERROR'; readonly error: 'TIMEOUT' | 'BUSY' | 'QUOTA' | 'SDK' };

export interface Vector {
  readonly id: string;
  readonly description: string;
  readonly now: string;
  /** Either inline facts or a persona file under fixtures/personas. */
  readonly facts?: Readonly<Record<string, Json>>;
  readonly persona?: string;
  /** Facts merged over the persona's (a JSON null removes that fact). */
  readonly factsPatch?: Readonly<Record<string, Json>>;
  readonly profile: {
    readonly lat: number;
    readonly lon: number;
    readonly radiusKm: number;
  } | null;
  /** Fixture file names under fixtures/. */
  readonly trials: readonly string[];
  readonly verdicts?: Readonly<Record<string, 'APPLIES' | 'DOES_NOT_APPLY' | 'UNKNOWN'>>;
  readonly config?: { readonly shortlistSize?: number; readonly batchSize?: number };
  /** Replies for the planned judge batches, in order. Validated, merged, then re-screened. */
  readonly judgeReplies?: readonly VectorReply[];
  readonly doorCheckPlan?: { readonly therapyClass: string; readonly newMetastaticLine: boolean };
  /** Crossroads paths, simulated against the screening after the judge round. */
  readonly crossroadsPaths?: readonly {
    readonly id: string;
    readonly kind: 'THERAPY' | 'TRIAL' | 'TRIAL_ON_DATE' | 'WATCH';
    readonly therapyClass?: string;
    readonly nctId?: string;
  }[];
  readonly crossroadsStopMonths?: number;
  readonly expect: Readonly<Record<string, Json>>;
}

export function loadVectors(): Vector[] {
  return readdirSync(vectorsDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(vectorsDir, f), 'utf8')) as Vector);
}

export function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(fixturesDir, name), 'utf8'));
}

export function loadPersona(name: string): { facts: Record<string, Json> } {
  return JSON.parse(readFileSync(join(fixturesDir, 'personas', `${name}.json`), 'utf8')) as {
    facts: Record<string, Json>;
  };
}

export function listFixtures(): string[] {
  return readdirSync(fixturesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
}
