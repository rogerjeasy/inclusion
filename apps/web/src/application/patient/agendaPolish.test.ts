// The agenda polisher's prompt and fail-closed validator (the shared cases are in
// packages/conformance/visits/agenda-polish.json; these cover the edges around them).
import { describe, expect, it } from 'vitest';
import { MAX_POLISH_LINES, polishPrompt, validatePolish, type AgendaLine } from './agendaPolish';

const line = (id: string, text: string, keep: string[] = []): AgendaLine => ({ id, text, keep });

describe('agenda polishing', () => {
  it('asks about at most 20 lines, each with its id', () => {
    const lines = Array.from({ length: 25 }, (_, i) => line(`l${i}`, `Ask question number ${i}.`));
    const p = polishPrompt(lines, 'en') ?? '';
    expect(p.split('\n').filter((x) => x.startsWith('[l'))).toHaveLength(MAX_POLISH_LINES);
    expect(polishPrompt([], 'en')).toBeNull();
  });

  it('only rewrites lines it was given, and only with what they said', () => {
    const lines = [line('a', 'Ask for your ECOG score.', ['ECOG'])];
    expect(
      validatePolish(lines, { items: [{ id: 'a', text: 'Could you tell me my ECOG score?' }] }),
    ).toEqual({
      a: 'Could you tell me my ECOG score?',
    });
    // Never adds "eligible", never drops a protected value, never invents a number.
    for (const text of [
      'Ask for your ECOG score: you may be eligible.',
      'Ask for your performance score.',
      'Ask for your ECOG score from 2025.',
    ])
      expect(validatePolish(lines, { items: [{ id: 'a', text }] })).toEqual({});
    expect(validatePolish(lines, null)).toEqual({});
    expect(validatePolish(lines, { items: 'a' })).toEqual({});
  });
});
