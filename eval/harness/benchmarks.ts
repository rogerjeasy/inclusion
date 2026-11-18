// The benchmark files, typed. JSON so that every platform (web, Android, iOS runners) reads the same
// data; tests check each file's shape and labels (*.test.ts). Browser-safe.
import f1 from '../../packages/conformance/fixtures/NCT99000001.json' with { type: 'json' };
import f2 from '../../packages/conformance/fixtures/NCT99000002.json' with { type: 'json' };
import f3 from '../../packages/conformance/fixtures/NCT99000003.json' with { type: 'json' };
import f4 from '../../packages/conformance/fixtures/NCT99000004.json' with { type: 'json' };
import f5 from '../../packages/conformance/fixtures/NCT99000005.json' with { type: 'json' };
import f6 from '../../packages/conformance/fixtures/NCT99000006.json' with { type: 'json' };
import f7 from '../../packages/conformance/fixtures/NCT99000007.json' with { type: 'json' };
import f8 from '../../packages/conformance/fixtures/NCT99000008.json' with { type: 'json' };
import f9 from '../../packages/conformance/fixtures/NCT99000009.json' with { type: 'json' };
import daniel from '../../packages/conformance/fixtures/personas/daniel.json' with { type: 'json' };
import mei from '../../packages/conformance/fixtures/personas/mei.json' with { type: 'json' };
import rosa from '../../packages/conformance/fixtures/personas/rosa.json' with { type: 'json' };
import type { CriteriaProgram, Facts } from '../../apps/web/src/domain';
import e1 from '../benchmarks/e1-compiler.json' with { type: 'json' };
import e2 from '../benchmarks/e2-notes.json' with { type: 'json' };
import e3 from '../benchmarks/e3-judge.json' with { type: 'json' };
import e4 from '../benchmarks/e4-end-to-end.json' with { type: 'json' };
import e4Trials from '../benchmarks/e4-trials.json' with { type: 'json' };
import type { CompilerBenchmark } from './e1';
import type { NotesBenchmark } from './e2';
import type { JudgeBenchmark } from './e3';
import type { E4Benchmark, E4Inputs, E4Persona } from './e4';

export const E1_BENCHMARK = e1 as unknown as CompilerBenchmark;
export const E2_BENCHMARK = e2 as unknown as NotesBenchmark;
export const E3_BENCHMARK = e3 as unknown as JudgeBenchmark;
export const E4_BENCHMARK = e4 as unknown as E4Benchmark;

/** The trials of E4: the conformance fixtures it names, then its own trials. */
export const E4_TRIALS = [
  f1,
  f2,
  f3,
  f4,
  f5,
  f6,
  f7,
  f8,
  f9,
  ...e4Trials,
] as unknown as readonly CriteriaProgram[];

const PERSONAS: Readonly<Record<string, Facts>> = {
  rosa: rosa.facts as unknown as Facts,
  mei: mei.facts as unknown as Facts,
  daniel: daniel.facts as unknown as Facts,
};

function e4Facts(p: E4Persona): Facts {
  const s = p.source;
  const facts =
    'conformancePersona' in s
      ? PERSONAS[s.conformancePersona]
      : (E3_BENCHMARK.patients.find((x) => x.id === s.e3Patient)?.facts as Facts | undefined);
  if (facts === undefined) throw new Error(`E4 persona ${p.id}: unknown source`);
  return facts;
}

export const E4_INPUTS: E4Inputs = { bench: E4_BENCHMARK, trials: E4_TRIALS, factsOf: e4Facts };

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
