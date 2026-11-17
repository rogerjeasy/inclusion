import { barHeights, registryUrl } from './showcase';

describe('barHeights', () => {
  it('scales to the tallest bar and keeps small non-zero counts visible', () => {
    expect(barHeights([2, 181, 213, 93, 4, 81])).toEqual([4, 32, 38, 17, 4, 14]);
  });
  it('draws nothing for zero', () => {
    expect(barHeights([0, 0])).toEqual([0, 0]);
    expect(barHeights([])).toEqual([]);
  });
});

describe('registryUrl', () => {
  it('links to the study on ClinicalTrials.gov', () => {
    expect(registryUrl('NCT05564377')).toBe('https://clinicaltrials.gov/study/NCT05564377');
  });
});
