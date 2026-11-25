import { describe, expect, it } from 'vitest';
import type { Verdict } from '../../apps/web/src/domain';
import { E3_BENCHMARK as bench } from './benchmarks';
import { benchmarkSize, runE3 } from './e3';
import { promptOracle } from './fakes';
import { CallMeter, fakeBackend } from './model';
import {
  CARD_BACKENDS,
  measuredRow,
  publishBlocker,
  renderSection,
  SECTION_BEGIN,
  SECTION_END,
  spliceSection,
  updateReportCard,
  type BenchmarkSizes,
  type ReportCard,
} from './report';

const size = benchmarkSize(bench);
const fallback = { benchmark: bench.id, size };
const AT = '2026-11-18T21:00:00.000Z';
const gold = new Map(bench.patients.flatMap((p) => p.questions.map((q) => [q.id, q.gold])));
const sizes: BenchmarkSizes = {
  e1: { id: 'compiler-e1-v1', trials: 8, criteria: 75 },
  e2: { id: 'notes-e2-v1', notes: 76, facts: 90 },
  e3: { id: bench.id, patients: 10, questions: size },
  e4: { id: 'e2e-e4-v1', patients: 6, trials: 15 },
};

describe('Model Report Card (contract C6)', () => {
  it('starts with every backend not measured and no numbers at all', () => {
    const card = updateReportCard(null, null, AT, fallback);
    expect(card.benchmark).toBe('judge-e3-v1');
    expect(card.benchmarkSize).toBe(size);
    expect(card.rows.map((r) => r.backend)).toEqual([...CARD_BACKENDS]);
    for (const r of card.rows) {
      expect(r.status).toBe('not-measured');
      expect([r.agreement, r.unsafeErrorRate, r.unknownRate, r.measuredAt]).toEqual([
        null,
        null,
        null,
        null,
      ]);
      expect(r.n).toBe(0);
      expect(r.note).toMatch(/^Not measured yet/);
    }
  });

  it('has exactly the fields of the contract', () => {
    const card = updateReportCard(null, null, AT, fallback);
    expect(Object.keys(card).sort()).toEqual(['benchmark', 'benchmarkSize', 'generatedAt', 'rows']);
    expect(Object.keys(card.rows[0] ?? {}).sort()).toEqual(
      [
        'agreement',
        'backend',
        'measuredAt',
        'model',
        'n',
        'note',
        'status',
        'unknownRate',
        'unsafeErrorRate',
      ].sort(),
    );
  });

  it('publishes a complete rules-only run and keeps the other rows', async () => {
    const e3 = await runE3(bench, null);
    expect(publishBlocker('rules-only', e3)).toBeNull();
    const row = measuredRow('rules-only', 'none (no model)', e3, AT);
    const before = updateReportCard(null, null, AT, fallback);
    const card = updateReportCard(before, { row, benchmark: bench.id, size }, AT, fallback);
    const r = card.rows.find((x) => x.backend === 'rules-only');
    expect(r).toMatchObject({ status: 'measured', unsafeErrorRate: 0, unknownRate: 1, n: size });
    expect(r?.agreement).toBe(e3.metrics.agreement);
    expect(card.rows.filter((x) => x.status === 'measured')).toHaveLength(1);
  });

  it('never publishes an incomplete, fake or error-ridden run', async () => {
    const oracle = fakeBackend((t) => promptOracle(t, (id) => gold.get(id) as Verdict));
    expect(publishBlocker('fake', await runE3(bench, oracle))).toMatch(/fake/);
    const capped = await runE3(
      bench,
      new CallMeter({ ...oracle, id: 'cloud-judge' }, { maxCalls: 2 }),
    );
    expect(publishBlocker('cloud-judge', capped)).toMatch(/measured/);
    const quota = await runE3(bench, {
      ...oracle,
      id: 'cloud-judge',
      call: async () => ({ reply: { kind: 'ERROR', error: 'QUOTA' }, source: null }),
    });
    expect(publishBlocker('cloud-judge', quota)).toMatch(/model error/);
  });

  it('says when the Apple row was measured on a Mac, not on an iPhone', async () => {
    const e3 = await runE3(bench, null);
    const mac = measuredRow(
      'apple-foundation-models',
      'Apple Foundation Models (macOS 27)',
      e3,
      AT,
    );
    expect(mac.note).toMatch(/Measured on a Mac.*not on an iPhone\.$/);
    const phone = measuredRow(
      'apple-foundation-models',
      'Apple Foundation Models (iOS 27)',
      e3,
      AT,
    );
    expect(phone.note).not.toMatch(/Mac/);
  });

  it('drops measured rows when the benchmark version changes', async () => {
    const e3 = await runE3(bench, null);
    const row = measuredRow('rules-only', 'none', e3, AT);
    const v1 = updateReportCard(null, { row, benchmark: 'judge-e3-v1', size }, AT, fallback);
    const v2: ReportCard = updateReportCard(
      v1,
      { row: { ...row, backend: 'cloud-judge' }, benchmark: 'judge-e3-v2', size: 10 },
      AT,
      fallback,
    );
    expect(v2.benchmark).toBe('judge-e3-v2');
    expect(v2.rows.find((x) => x.backend === 'rules-only')?.status).toBe('not-measured');
    expect(v2.rows.find((x) => x.backend === 'cloud-judge')?.status).toBe('measured');
  });
});

describe('RESULTS.md section', () => {
  it('says "Not measured yet" for everything that has no full run', () => {
    const card = updateReportCard(null, null, AT, fallback);
    const s = renderSection(sizes, card, []);
    expect(s).toContain('E3 criterion judging');
    expect(s.match(/Not measured yet/g)?.length).toBeGreaterThanOrEqual(5);
    expect(s).not.toMatch(/\d+\.\d%/);
  });

  it('is appended once and then replaced in place, leaving the rest of the file alone', () => {
    const doc = '# Evaluation results\n\nModel selection text.\n';
    const once = spliceSection(doc, 'first');
    expect(once).toContain(SECTION_BEGIN);
    expect(once).toContain(SECTION_END);
    const twice = spliceSection(spliceSection(once, 'second'), 'third');
    expect(twice).toContain('third');
    expect(twice).not.toContain('first');
    expect(twice).not.toContain('second');
    expect(twice.startsWith(doc.trimEnd())).toBe(true);
    expect(twice.match(/harness:begin/g)).toHaveLength(1);
  });
});
