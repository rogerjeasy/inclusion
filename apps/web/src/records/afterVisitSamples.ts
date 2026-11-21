// Synthetic After-Visit Summaries for the demo patients (Visit Loop). No real person, clinic or
// clinician: every name below is invented. Rosa's plays the whole loop: an LVEF result that answers
// her open heart-function question, and a planned capecitabine start that triggers the proactive
// Door Check. Shared with Android and iOS through packages/conformance/records/after-visit.json.
import type { SampleId } from './samples';

export interface SampleAfterVisit {
  readonly title: string;
  readonly text: string;
}

const ROSA = [
  'AFTER-VISIT SUMMARY (synthetic)',
  'Patient: Rosa (synthetic) · Breast oncology clinic (synthetic)',
  'Results reviewed today:',
  'Echo 2026-10: LVEF 58%.',
  'Platelets and blood counts were reviewed and are stable.',
  'Plan: start capecitabine 1000 mg/m2 twice daily, days 1-14 every 21 days.',
  'Plan: repeat CT chest, abdomen and pelvis in 9 weeks.',
  'Next visit: 2026-12-15 with blood work before.',
].join('\n');

const DANIEL = [
  'AFTER-VISIT SUMMARY (synthetic)',
  'Patient: Daniel (synthetic) · Thoracic oncology clinic (synthetic)',
  'ECOG performance status: 1.',
  'Continue osimertinib 80 mg daily.',
  'Plan: repeat MRI brain in 3 months.',
  'Next visit: 2027-01-12.',
].join('\n');

const MEI = [
  'AFTER-VISIT SUMMARY (synthetic)',
  'Patient: Mei (synthetic) · Oncology clinic (synthetic)',
  'Plan: start carboplatin and pemetrexed.',
  'Next visit: 2026-12-08.',
].join('\n');

export const SAMPLE_AFTER_VISITS: Readonly<Record<SampleId, SampleAfterVisit>> = {
  rosa: { title: 'After-Visit Summary (synthetic)', text: ROSA },
  daniel: { title: 'After-Visit Summary (synthetic)', text: DANIEL },
  mei: { title: 'After-Visit Summary (synthetic)', text: MEI },
};

export const sampleAfterVisit = (id: string | undefined): SampleAfterVisit | null =>
  id !== undefined && id in SAMPLE_AFTER_VISITS
    ? (SAMPLE_AFTER_VISITS[id as SampleId] ?? null)
    : null;

/** The demo's synthetic visit (invented clinician and clinic), added for today on request. */
export const SAMPLE_VISIT = {
  clinician: 'Dr. Patel (synthetic)',
  place: 'Oncology clinic (synthetic)',
  time: '10:30',
} as const;
