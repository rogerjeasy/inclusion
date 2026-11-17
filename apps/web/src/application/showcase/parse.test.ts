import { SHOWCASE_FIXTURE } from '../../test/fakeShowcase';
import { parseShowcase } from './parse';

const clone = (): Record<string, unknown> => JSON.parse(JSON.stringify(SHOWCASE_FIXTURE));

describe('parseShowcase', () => {
  it('accepts a well-formed showcase unchanged', () => {
    expect(parseShowcase(clone())).toEqual(SHOWCASE_FIXTURE);
  });

  it('rejects anything that isn’t this version of the showcase', () => {
    expect(parseShowcase(null)).toBeNull();
    expect(parseShowcase('{}')).toBeNull();
    expect(parseShowcase({ ...clone(), v: 2 })).toBeNull();
    expect(parseShowcase({ ...clone(), builtAt: 'yesterday' })).toBeNull();
    expect(
      parseShowcase({ ...clone(), bundle: { version: -1, trials: 1, builtAt: '' } }),
    ).toBeNull();
    expect(
      parseShowcase({ ...clone(), patient: { id: 'x', name: 'X', facts: 1, groups: {} } }),
    ).toBeNull();
  });

  it('drops a malformed trial instead of showing it', () => {
    const raw = clone();
    const [first, second, third] = raw.trials as Record<string, unknown>[];
    raw.trials = [
      { ...first, id: 'SAMPLE-101' },
      { ...second, opensOn: undefined },
      { ...third, condition: 'melanoma' },
      first,
      'nonsense',
    ];
    expect((parseShowcase(raw)?.trials ?? []).map((t) => t.id)).toEqual(['NCT00000001']);
  });

  it('keeps only known phases, stats and ledger rows', () => {
    const raw = clone();
    (raw.trials as Record<string, unknown>[])[0]!.phase = ['PHASE2', 'PHASE9'];
    raw.stats = [
      ...(raw.stats as unknown[]),
      { id: 'demo', value: 1 },
      { id: 'trials', value: -3 },
    ];
    raw.ledger = [
      ...(raw.ledger as unknown[]),
      { id: 'x', kind: 'upload', bytesSent: 9, bytesReceived: 0, at: '2026-11-16T08:00:00Z' },
    ];
    const s = parseShowcase(raw);
    expect(s?.trials[0]?.phase).toEqual(['PHASE2']);
    expect(s?.stats).toEqual(SHOWCASE_FIXTURE.stats);
    expect(s?.ledger).toEqual(SHOWCASE_FIXTURE.ledger);
  });

  it('treats a missing preview, quote or question as absent, not as an error', () => {
    const raw = { ...clone(), screening: { nctId: 'bad' }, evidence: 7, topFact: { fact: 'x' } };
    expect(parseShowcase(raw)).toMatchObject({ screening: null, evidence: null, topFact: null });
  });
});
