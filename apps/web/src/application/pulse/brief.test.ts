// The Symptom Story inside the Oncologist Brief (printed and shared, encrypted, with the care team).
import { describe, expect, it } from 'vitest';
import { buildBrief, parseBrief } from '../patient/brief';
import { SHIPPED_TRIAGE_PROGRAM } from './PulseProvider';
import { samplePulse } from './samples';

const base = {
  facts: {},
  results: { trials: [], ranking: [], excluded: [] } as unknown as Parameters<
    typeof buildBrief
  >[0]['results'],
  programs: [],
  impacts: [],
  calendar: [],
  doorChecks: [],
  createdAt: '2026-11-21T10:00:00.000Z',
  bundleVersion: 1,
};

describe('Symptom Story in the brief', () => {
  it('adds the last seven days of check-ins as a new section', () => {
    const rosa = samplePulse('rosa', '2026-11-21', SHIPPED_TRIAGE_PROGRAM);
    const brief = buildBrief({ ...base, pulse: { checkins: rosa.checkins, today: '2026-11-21' } });
    expect(brief.symptomStory?.logged).toBe(6);
    expect(brief.symptomStory?.temperature.feverDays).toBe(1);
    expect(brief.symptomStory?.red).toBe(1);
    // The patient's own words stay out of the shared brief: only ratings travel.
    expect(JSON.stringify(brief)).not.toContain("can't eat much");
    expect(parseBrief(JSON.parse(JSON.stringify(brief)))?.symptomStory).toEqual(brief.symptomStory);
  });

  it('leaves the section out without check-ins, and drops a malformed one when decrypting', () => {
    expect(buildBrief({ ...base, pulse: { checkins: [], today: '2026-11-21' } }).symptomStory).toBe(
      undefined,
    );
    const brief = buildBrief(base);
    expect(parseBrief({ ...brief, symptomStory: { days: 'x' } })?.symptomStory).toBeUndefined();
  });
});
