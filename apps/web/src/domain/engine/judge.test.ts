import { loadFixture } from '@inclusion/conformance';
import {
  buildJudgePrompt,
  mergeVerdicts,
  planJudging,
  validateJudgeReply,
  type JudgeBatch,
} from './judge';
import { screen } from './screen';
import { summarize } from './summary';
import type { CriteriaProgram, SoftQuestion } from './types';

const base = loadFixture('NCT99000001.json') as CriteriaProgram;
const facts = { age_years: { value: 54 }, ecog: { value: 1, observedAt: '2026-11-01' } };
const summary = summarize(facts, '2026-11-20');

function trialWith(nctId: string, soft: SoftQuestion[]): CriteriaProgram {
  return { ...base, nctId, hard: [], soft };
}
const q = (
  id: string,
  qhash: string,
  factsList: string[],
  question = `Question ${id}?`,
): SoftQuestion => ({
  id,
  kind: 'INCLUSION',
  span: 'x',
  question,
  plainQuestion: question,
  facts: factsList,
  qhash,
});

describe('planJudging (§10.4)', () => {
  it('judges an identical question shared by several trials once, with the union of their facts', () => {
    const trials = [
      trialWith('NCT99100001', [q('s1', 'sha256:aaaaaaaa', ['lvef_percent'])]),
      trialWith('NCT99100002', [q('s1', 'sha256:aaaaaaaa', ['conditions'])]),
    ];
    const results = screen({ facts, trials, profile: null, verdicts: {}, now: '2026-11-20' });
    const batches = planJudging(results, trials, {});
    expect(batches).toHaveLength(1);
    expect(batches[0]?.questions).toEqual([
      {
        label: 'q1',
        qhash: 'sha256:aaaaaaaa',
        question: 'Question s1?',
        facts: ['lvef_percent', 'conditions'],
      },
    ]);
  });

  it('caps batches at 5, skips cached verdicts and over-long questions (I10)', () => {
    const soft = Array.from({ length: 8 }, (_, i) =>
      q(`s${i + 1}`, `sha256:0000000${i}`, ['ecog']),
    );
    soft.push(q('s9', 'sha256:99999999', ['ecog'], 'x'.repeat(301)));
    const trials = [trialWith('NCT99100003', soft)];
    const results = screen({ facts, trials, profile: null, verdicts: {}, now: '2026-11-20' });
    const batches = planJudging(results, trials, { 'sha256:00000000': 'APPLIES' });
    expect(batches.map((b) => b.questions.length)).toEqual([5, 2]);
    expect(batches.flatMap((b) => b.questions.map((x) => x.qhash))).not.toContain(
      'sha256:00000000',
    );
    expect(batches.flatMap((b) => b.questions.map((x) => x.qhash))).not.toContain(
      'sha256:99999999',
    );
    expect(
      planJudging(results, trials, {}, { batchSize: 3 }).map((b) => b.questions.length),
    ).toEqual([3, 3, 2]);
  });
});

describe('buildJudgePrompt', () => {
  const batch: JudgeBatch = {
    questions: [{ label: 'q1', qhash: 'sha256:x', question: 'Is ECOG 0 or 1?', facts: ['ecog'] }],
  };
  const prompt = buildJudgePrompt(summary, batch);

  it('contains the summary and the questions with their citable facts', () => {
    expect(prompt).toContain(summary.text);
    expect(prompt).toContain('q1 Is ECOG 0 or 1? [facts: F33]');
  });

  it('stays within the input budget of about 1,100 tokens for 5 questions', () => {
    const five: JudgeBatch = {
      questions: Array.from({ length: 5 }, (_, i) => ({
        label: `q${i + 1}`,
        qhash: `h${i}`,
        question: 'y'.repeat(300),
        facts: ['ecog'],
      })),
    };
    expect(
      Math.ceil(new TextEncoder().encode(buildJudgePrompt(summary, five)).length / 3),
    ).toBeLessThanOrEqual(1100);
  });
});

describe('validateJudgeReply (§10.5)', () => {
  const batch: JudgeBatch = {
    questions: [
      { label: 'q1', qhash: 'h1', question: 'Is ECOG 0 or 1?', facts: ['ecog'] },
      { label: 'q2', qhash: 'h2', question: 'Adequate heart function?', facts: ['lvef_percent'] },
    ],
  };
  const run = (text: string) =>
    validateJudgeReply({ kind: 'TEXT', text }, batch, summary).map((v) => [v.verdict, v.reason]);

  it('accepts a cited verdict and never upgrades an UNKNOWN', () => {
    expect(
      run(
        '[{"id":"q1","verdict":"APPLIES","facts":["F33"]},{"id":"q2","verdict":"UNKNOWN","facts":[]}]',
      ),
    ).toEqual([
      ['APPLIES', 'ACCEPTED'],
      ['UNKNOWN', 'MODEL_UNKNOWN'],
    ]);
  });

  it('rejects citing an UNKNOWN fact, an invented label, a fact outside the question, and fact names', () => {
    expect(run('[{"id":"q2","verdict":"APPLIES","facts":["F34"]}]')[1]).toEqual([
      'UNKNOWN',
      'CITED_UNAVAILABLE_FACT',
    ]);
    expect(run('[{"id":"q1","verdict":"APPLIES","facts":["F99"]}]')[0]).toEqual([
      'UNKNOWN',
      'CITED_UNAVAILABLE_FACT',
    ]);
    expect(run('[{"id":"q1","verdict":"APPLIES","facts":["F1"]}]')[0]).toEqual([
      'UNKNOWN',
      'CITED_FACT_NOT_IN_QUESTION',
    ]);
    expect(run('[{"id":"q1","verdict":"APPLIES","facts":["ecog"]}]')[0]).toEqual([
      'UNKNOWN',
      'CITED_UNAVAILABLE_FACT',
    ]);
    expect(run('[{"id":"q1","verdict":"APPLIES","facts":["F33","F34"]}]')[0]).toEqual([
      'UNKNOWN',
      'CITED_UNAVAILABLE_FACT',
    ]);
  });

  it('fails the whole batch on non-JSON, prose around JSON, wrong types and non-array payloads', () => {
    for (const text of [
      '',
      'Sure! [{"id":"q1"}]',
      '{"id":"q1"}',
      '[{"id":1,"verdict":"APPLIES","facts":[]}]',
      '[{"id":"q1","verdict":"APPLIES","facts":"F33"}]',
      'null',
      '[null]',
    ]) {
      const reasons = new Set(run(text).map(([, r]) => r));
      expect(reasons.size, text).toBe(1);
      expect(['MALFORMED', 'SCHEMA_MISMATCH']).toContain([...reasons][0]);
    }
  });

  it('treats every SDK failure as UNKNOWN for the whole batch and keeps it out of the cache', () => {
    for (const error of ['TIMEOUT', 'BUSY', 'QUOTA', 'SDK'] as const) {
      const v = validateJudgeReply({ kind: 'ERROR', error }, batch, summary);
      expect(
        v.every((x) => x.verdict === 'UNKNOWN' && x.reason === 'MODEL_ERROR' && !x.cacheable),
      ).toBe(true);
      expect(mergeVerdicts({}, v)).toEqual({});
    }
  });

  it('caches accepted and definitive UNKNOWN verdicts but not transient failures', () => {
    const v = validateJudgeReply(
      { kind: 'TEXT', text: '[{"id":"q1","verdict":"DOES_NOT_APPLY","facts":["F33"]}]' },
      batch,
      summary,
    );
    expect(mergeVerdicts({ old: 'APPLIES' }, v)).toEqual({ old: 'APPLIES', h1: 'DOES_NOT_APPLY' });
  });
});
