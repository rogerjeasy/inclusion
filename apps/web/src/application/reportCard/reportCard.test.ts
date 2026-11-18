import { describe, expect, it } from 'vitest';
import { REPORT_CARD } from '.';
import { parseReportCard, REPORT_BACKENDS } from './reportCard';

const measured = {
  backend: 'gemini-nano-web',
  model: 'Gemini Nano',
  status: 'measured',
  agreement: 0.912,
  unsafeErrorRate: 0.008,
  unknownRate: 0.11,
  n: 120,
  measuredAt: '2026-11-17T10:00:00.000Z',
  note: 'Chrome 141, desktop',
};

describe('Model Report Card (OPS-03)', () => {
  it('ships the bundled file, with a row for every backend', () => {
    expect(REPORT_CARD).not.toBeNull();
    expect(REPORT_CARD?.rows.map((r) => r.backend)).toEqual([...REPORT_BACKENDS]);
  });

  it('keeps the numbers of a measured row', () => {
    const c = parseReportCard({ benchmark: 'judge-e3-v1', benchmarkSize: 120, rows: [measured] });
    expect(c?.rows).toEqual([measured]);
  });

  it('never shows a number the harness did not measure', () => {
    const c = parseReportCard({
      benchmark: 'judge-e3-v1',
      benchmarkSize: 120,
      rows: [
        { ...measured, agreement: 1.4 },
        { ...measured, backend: 'cloud-judge', status: 'not-measured' },
        { ...measured, backend: 'rules-only', measuredAt: 'yesterday' },
        { backend: 'someone-else', status: 'measured', agreement: 1 },
      ],
    });
    expect(c?.rows.map((r) => [r.backend, r.status])).toEqual([
      ['gemini-nano-web', 'not-measured'],
      ['cloud-judge', 'not-measured'],
      ['rules-only', 'not-measured'],
    ]);
    expect(c?.rows.some((r) => 'agreement' in r)).toBe(false);
  });

  it('reads the harness’s not-measured rows, whose numbers are null', () => {
    const c = parseReportCard({
      benchmark: 'judge-e3-v1',
      benchmarkSize: 141,
      rows: [
        {
          backend: 'gemini-nano-web',
          model: 'Gemini Nano',
          status: 'not-measured',
          agreement: null,
          unsafeErrorRate: null,
          unknownRate: null,
          n: 0,
          measuredAt: null,
          note: 'Not measured yet.',
        },
      ],
    });
    expect(c?.rows).toEqual([
      {
        backend: 'gemini-nano-web',
        model: 'Gemini Nano',
        status: 'not-measured',
        note: 'Not measured yet.',
      },
    ]);
  });

  it('rejects a file that is not a report card', () => {
    expect(parseReportCard(null)).toBeNull();
    expect(parseReportCard({ rows: [] })).toBeNull();
    expect(parseReportCard({ benchmark: 'x' })).toBeNull();
  });
});
