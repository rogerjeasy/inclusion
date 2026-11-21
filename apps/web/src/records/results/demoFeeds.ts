// Synthetic new results for the sample patients (Judge Quick-Start), as a portal would deliver them,
// one delivery per "Check for new results". Every value, date and sentence is invented; no real
// person's data is here (AGENTS.md §2.4). The story for Rosa: her blood counts dipped after her last
// cycle (6 Nov), then recovered (19 Nov) on the same night a CT report arrived with a new 6 mm nodule.
import type { Bundle, FhirResource } from 'fhir/r4';

export interface DemoDelivery {
  /** Synthetic portal name shown with the delivery. */
  readonly label: string;
  readonly bundle: Bundle;
}

const LOINC = 'http://loinc.org';

const cc = (code: string, display: string) => ({
  coding: [{ system: LOINC, code, display }],
  text: display,
});

function b64(text: string): string {
  let bin = '';
  for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b);
  return btoa(bin);
}

const lab = (
  id: string,
  loinc: string,
  name: string,
  value: number,
  unit: string,
  date: string,
  low?: number,
  high?: number,
): FhirResource => ({
  resourceType: 'Observation',
  id,
  status: 'final',
  category: [
    {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/observation-category',
          code: 'laboratory',
        },
      ],
    },
  ],
  code: cc(loinc, name),
  effectiveDateTime: date,
  valueQuantity: { value, unit },
  ...((low !== undefined || high !== undefined) && {
    referenceRange: [
      {
        ...(low !== undefined && { low: { value: low, unit } }),
        ...(high !== undefined && { high: { value: high, unit } }),
      },
    ],
  }),
});

const report = (
  id: string,
  loinc: string,
  title: string,
  date: string,
  text: string,
): FhirResource => ({
  resourceType: 'DiagnosticReport',
  id,
  status: 'final',
  code: cc(loinc, title),
  effectiveDateTime: date,
  presentedForm: [{ contentType: 'text/plain', data: b64(text) }],
});

const bundle = (resources: FhirResource[]): Bundle => ({
  resourceType: 'Bundle',
  type: 'collection',
  entry: resources.map((resource) => ({ resource })),
});

const cbc = (p: string, date: string, anc: number, plt: number, hgb: number, wbc: number) => [
  lab(`${p}-anc`, '751-8', 'Neutrophils [#/volume] in Blood', anc, '10*3/uL', date, 1.5, 8),
  lab(`${p}-plt`, '777-3', 'Platelets [#/volume] in Blood', plt, '10*3/uL', date, 150, 400),
  lab(`${p}-hgb`, '718-7', 'Hemoglobin [Mass/volume] in Blood', hgb, 'g/dL', date, 12, 16),
  lab(`${p}-wbc`, '6690-2', 'Leukocytes [#/volume] in Blood', wbc, '10*3/uL', date, 4, 11),
];

const PORTAL = 'Synthetic portal';

const ROSA: readonly DemoDelivery[] = [
  {
    label: PORTAL,
    bundle: bundle([
      ...cbc('rosa-cbc-1106', '2026-11-06', 0.9, 98, 9.6, 2.4),
      lab(
        'rosa-cea-1106',
        '2039-6',
        'Carcinoembryonic Ag [Mass/volume] in Serum',
        4.1,
        'ng/mL',
        '2026-11-06',
        undefined,
        3,
      ),
    ]),
  },
  {
    label: PORTAL,
    bundle: bundle([
      ...cbc('rosa-cbc-1119', '2026-11-19', 1.8, 165, 10.8, 4.2),
      lab(
        'rosa-cea-1119',
        '2039-6',
        'Carcinoembryonic Ag [Mass/volume] in Serum',
        3.2,
        'ng/mL',
        '2026-11-19',
        undefined,
        3,
      ),
      report(
        'rosa-ct-1119',
        '18748-4',
        'CT chest, abdomen and pelvis with contrast',
        '2026-11-19',
        [
          'CT CHEST, ABDOMEN AND PELVIS WITH CONTRAST (synthetic)',
          'COMPARISON: CT chest, abdomen and pelvis of 16 October 2026.',
          'FINDINGS: The right lower lobe nodule measures 1.9 cm, previously 2.1 cm. There is a new 6 mm nodule in the left upper lobe. Sclerotic lesions in T8 and the left iliac bone are unchanged. No pleural effusion. The liver is normal.',
          'IMPRESSION:',
          '1. New 6 mm nodule in the left upper lobe, too small to characterize.',
          '2. Right lower lobe nodule measures 1.9 cm, previously 2.1 cm.',
          '3. Sclerotic bone lesions, otherwise stable.',
        ].join('\n'),
      ),
    ]),
  },
];

const DANIEL: readonly DemoDelivery[] = [
  {
    label: PORTAL,
    bundle: bundle([
      lab(
        'daniel-plt-1118',
        '777-3',
        'Platelets [#/volume] in Blood',
        92,
        '10*3/uL',
        '2026-11-18',
        150,
        400,
      ),
      lab(
        'daniel-crcl-1118',
        '2164-2',
        'Creatinine renal clearance',
        70,
        'mL/min',
        '2026-11-18',
        60,
      ),
      lab(
        'daniel-cea-1118',
        '2039-6',
        'Carcinoembryonic Ag [Mass/volume] in Serum',
        11.2,
        'ng/mL',
        '2026-11-18',
        undefined,
        3,
      ),
    ]),
  },
];

const MEI: readonly DemoDelivery[] = [
  {
    label: PORTAL,
    bundle: bundle([
      lab(
        'mei-lvef-1117',
        '10230-1',
        'Left ventricular ejection fraction',
        55,
        '%',
        '2026-11-17',
        50,
      ),
      lab(
        'mei-ca153-1117',
        '6875-9',
        'Cancer Ag 15-3 [Units/volume] in Serum',
        38,
        'U/mL',
        '2026-11-17',
        undefined,
        30,
      ),
      report(
        'mei-mri-1117',
        '24590-2',
        'MRI brain with and without contrast',
        '2026-11-17',
        [
          'MRI BRAIN WITH AND WITHOUT CONTRAST (synthetic)',
          'COMPARISON: MRI brain of 2 October 2026.',
          'FINDINGS: Two treated metastases are unchanged in size. No new enhancing lesions.',
          'IMPRESSION: Two treated metastases, stable. No new intracranial lesions.',
        ].join('\n'),
      ),
    ]),
  },
];

const FEEDS: Readonly<Record<string, readonly DemoDelivery[]>> = {
  rosa: ROSA,
  daniel: DANIEL,
  mei: MEI,
};

/** The synthetic deliveries for one sample patient, in the order they "arrive". */
export const demoFeed = (sampleId: string): readonly DemoDelivery[] => FEEDS[sampleId] ?? [];
