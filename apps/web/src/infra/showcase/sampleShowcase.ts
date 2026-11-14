// Sample home-page content. Replace `load` with a call to the content API when it exists; the
// shape is fixed by ShowcasePort, so no screen changes. All trials and criteria are made up
// (the sample patient is synthetic), and the ids say so.
import type { Showcase, ShowcasePort } from '../../application';

export const SAMPLE_SHOWCASE: Showcase = {
  stats: [
    { id: 'healthData', value: 0 },
    { id: 'languages', value: 5 },
    { id: 'platforms', value: 3 },
    { id: 'demo', value: 1 },
  ],
  trials: [
    {
      id: 'SAMPLE-101',
      title: 'Targeted therapy for KRAS G12C non-small cell lung cancer',
      condition: 'lung',
      phase: 2,
      city: 'Zurich',
      visitsPerMonth: 2,
      status: 'possible',
    },
    {
      id: 'SAMPLE-102',
      title: 'Immunotherapy before surgery for stage II–III lung cancer',
      condition: 'lung',
      phase: 3,
      city: 'Geneva',
      visitsPerMonth: 4,
      status: 'unknown',
      factsAway: 1,
    },
    {
      id: 'SAMPLE-201',
      title: 'Antibody–drug conjugate for HER2-low metastatic breast cancer',
      condition: 'breast',
      phase: 3,
      city: 'Basel',
      visitsPerMonth: 3,
      status: 'possible',
    },
    {
      id: 'SAMPLE-202',
      title: 'Shorter radiotherapy after breast-conserving surgery',
      condition: 'breast',
      phase: 2,
      city: 'Lausanne',
      visitsPerMonth: 1,
      status: 'later',
      opensOn: '2026-12-03',
    },
    {
      id: 'SAMPLE-301',
      title: 'Liquid-biopsy-guided treatment for colorectal cancer',
      condition: 'colorectal',
      phase: 2,
      city: 'Bern',
      visitsPerMonth: 2,
      status: 'unknown',
      factsAway: 2,
    },
    {
      id: 'SAMPLE-401',
      title: 'Personalised mRNA vaccine with checkpoint therapy for melanoma',
      condition: 'melanoma',
      phase: 3,
      city: 'Boston',
      visitsPerMonth: 3,
      status: 'possible',
    },
  ],
  screening: {
    trialTitle: 'HER2-low metastatic breast cancer',
    criteria: [
      { id: 'age', text: 'Age 18 or older', result: 'met' },
      { id: 'her2', text: 'HER2-low (IHC 1+ or 2+)', result: 'met' },
      { id: 'ecog', text: 'Able to do daily activities (ECOG 0–1)', result: 'met' },
      { id: 'lines', text: 'No more than 2 earlier treatments', result: 'unknown' },
    ],
  },
  ledger: [
    {
      id: 'l1',
      kind: 'bundle',
      bytesSent: 0,
      bytesReceived: 2_400_000,
      at: '2026-11-14T08:02:00Z',
    },
    { id: 'l2', kind: 'screening', bytesSent: 0, bytesReceived: 0, at: '2026-11-14T08:02:05Z' },
    { id: 'l3', kind: 'brief', bytesSent: 0, bytesReceived: 0, at: '2026-11-14T08:10:00Z' },
  ],
};

/** A ShowcasePort backed by the sample data above. */
export function createSampleShowcase(): ShowcasePort {
  return { load: () => Promise.resolve(SAMPLE_SHOWCASE) };
}
