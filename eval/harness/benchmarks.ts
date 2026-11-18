// The benchmark files, typed. JSON so that every platform (web, Android, iOS runners) reads the same
// data; tests check each file's shape and labels (*.test.ts). Browser-safe.
import e2 from '../benchmarks/e2-notes.json' with { type: 'json' };
import e3 from '../benchmarks/e3-judge.json' with { type: 'json' };
import type { NotesBenchmark } from './e2';
import type { JudgeBenchmark } from './e3';

export const E2_BENCHMARK = e2 as unknown as NotesBenchmark;
export const E3_BENCHMARK = e3 as unknown as JudgeBenchmark;

/** The trap tags of judge-e3-v1 (benchmarks/README.md explains each). */
export const TRAP_TAGS: readonly string[] = [
  'plain',
  'negation',
  'compound',
  'threshold',
  'boundary',
  'units',
  'date-arithmetic',
  'date-granularity',
  'missing-fact',
  'stale-fact',
  'incomplete-list',
  'complete-list',
  'set-implication',
  'drug-class',
  'qualifier',
  'no-fact',
];
