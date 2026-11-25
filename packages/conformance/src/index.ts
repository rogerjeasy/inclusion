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

// ---------- Hearth (PRV-14): routing ladder and message envelope, format hearth-1 ----------

export const hearthDir = join(here, '..', 'hearth');

/** One of hearth/{ladder,hosts,envelope,lww,pairing,crypto,direct,push}.json. */
export function loadHearth(
  name: 'ladder' | 'hosts' | 'envelope' | 'lww' | 'pairing' | 'crypto' | 'direct' | 'push',
): unknown {
  return JSON.parse(readFileSync(join(hearthDir, `${name}.json`), 'utf8'));
}

export function listFixtures(): string[] {
  return readdirSync(fixturesDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
}

// ---------- Daily Pulse triage (triage-program-1) ----------

export const triageDir = join(here, '..', 'triage');
export const triageProgramPath = join(here, '..', 'records', 'triage-program-1.json');

/** One Daily Pulse vector: check-ins in, the triage decision and its trends out. */
export interface TriageVector {
  readonly id: string;
  readonly description: string;
  /** The device's local date. */
  readonly today: string;
  readonly currentEcog?: number;
  readonly checkins: readonly {
    readonly date: string;
    readonly ratings: Readonly<Record<string, Readonly<Record<string, number>>>>;
    readonly temperatureC?: number;
    readonly weightKg?: number;
  }[];
  /** [°F, expected °C] pairs for the converter. */
  readonly fahrenheit?: readonly (readonly [number, number])[];
  /** [lb, expected kg] pairs for the converter. */
  readonly pounds?: readonly (readonly [number, number])[];
  readonly expect: {
    readonly level: 'RED' | 'AMBER' | 'GREEN';
    readonly rules: readonly string[];
    /** The self-care tips that hold today, in program order. */
    readonly tips: readonly string[];
    readonly fatigueStreak: number;
    readonly drift: readonly {
      readonly fact: string;
      readonly value: number;
      readonly days: number;
    }[];
    readonly agenda: readonly {
      readonly id: string;
      readonly kind: string;
      readonly urgency: number;
      readonly messageKey: string;
    }[];
    /** The weight change over the last 30 days, when the vector checks it. */
    readonly weight?: {
      readonly fromKg: number;
      readonly toKg: number;
      readonly lossPercent: number;
    };
    readonly story: {
      readonly logged: number;
      readonly feverDays: number;
      readonly maxTemperature: number | null;
      readonly symptoms: readonly string[];
    };
  };
}

export function loadTriageVectors(): TriageVector[] {
  return readdirSync(triageDir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(triageDir, f), 'utf8')) as TriageVector);
}

export function loadTriageProgram(): unknown {
  return JSON.parse(readFileSync(triageProgramPath, 'utf8'));
}
