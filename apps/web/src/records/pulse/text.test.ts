import { describe, expect, it } from 'vitest';
import { cleanPulseText, pulseTextPrompt, readTemperature, validatePulseText } from './text';

const ROSA = "mouth sores, can't eat much, felt hot last night 38.4";

describe('Daily Pulse free text: quote check (no verbatim quote, no item)', () => {
  it('keeps graded items whose quote is in the entry', () => {
    const reply = JSON.stringify({
      items: [
        { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'mouth sores' },
        {
          symptom: 'decreased_appetite',
          attribute: 'interference',
          value: 2,
          quote: "can't eat much",
        },
      ],
    });
    expect(validatePulseText(reply, ROSA)).toEqual({
      items: [
        { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'mouth sores' },
        {
          symptom: 'decreased_appetite',
          attribute: 'interference',
          value: 2,
          quote: "can't eat much",
        },
      ],
      rejected: 0,
    });
  });

  it('drops invented quotes, unknown symptoms, attributes a symptom is not rated on and bad grades', () => {
    const reply = JSON.stringify({
      items: [
        { symptom: 'fatigue', attribute: 'severity', value: 3, quote: 'exhausted all day' },
        { symptom: 'hiccups', attribute: 'severity', value: 1, quote: 'mouth sores' },
        { symptom: 'diarrhea', attribute: 'severity', value: 2, quote: 'mouth sores' },
        { symptom: 'mouth_sores', attribute: 'severity', value: 7, quote: 'mouth sores' },
        { symptom: 'mouth_sores', attribute: 'severity', value: 2.5, quote: 'mouth sores' },
      ],
    });
    expect(validatePulseText(reply, ROSA)).toEqual({ items: [], rejected: 5 });
  });

  it('matches quotes ignoring case and spacing, and keeps one item per symptom attribute', () => {
    const reply = JSON.stringify({
      items: [
        { symptom: 'mouth_sores', attribute: 'severity', value: 2, quote: 'Mouth   Sores' },
        { symptom: 'mouth_sores', attribute: 'severity', value: 3, quote: 'mouth sores' },
      ],
    });
    expect(validatePulseText(reply, ROSA).items).toHaveLength(1);
  });

  it('returns nothing for a reply that is not JSON', () => {
    expect(validatePulseText('I think you have mucositis', ROSA)).toEqual({
      items: [],
      rejected: 0,
    });
    expect(validatePulseText('```json\n{"items":[]}\n```', ROSA)).toEqual({
      items: [],
      rejected: 0,
    });
  });

  it('puts only the entry in the prompt and asks for quotes', () => {
    const p = pulseTextPrompt(cleanPulseText(`  ${ROSA}\n\n`));
    expect(p).toContain(`ENTRY\n${ROSA}\n`);
    expect(p).toContain('"quote"');
  });
});

describe('readTemperature (a rule, never the model)', () => {
  it('reads Celsius and Fahrenheit, with or without units', () => {
    expect(readTemperature(ROSA)).toEqual({ celsius: 38.4, quote: '38.4' });
    expect(readTemperature('temp 101.2F this morning')).toEqual({ celsius: 38.4, quote: '101.2F' });
    expect(readTemperature('38,1 °C')).toEqual({ celsius: 38.1, quote: '38,1 °C' });
    expect(readTemperature('it was 100.4 degrees')?.celsius).toBe(38);
  });

  it('takes the highest of several and ignores numbers that are not temperatures', () => {
    expect(readTemperature('37.2 in the morning, 38.6 at night')?.celsius).toBe(38.6);
    expect(readTemperature('slept 12 hours, walked 200 steps')).toBeNull();
    expect(readTemperature('no fever')).toBeNull();
  });
});
