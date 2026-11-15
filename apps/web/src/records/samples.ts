// Sample patients (REC-05, Judge Quick-Start): three synthetic patients, each a FHIR R4 bundle that
// goes through the same deterministic mapper and Pathology Lens rules as real records. Every name,
// date and value here is invented. No real person's data is in this file (AGENTS.md §2.4).
import type { Bundle, FhirResource } from 'fhir/r4';
import type { Candidate } from './facts';

export type SampleId = 'rosa' | 'daniel' | 'mei';

export interface SamplePatient {
  readonly id: SampleId;
  /** Synthetic first name, shown with a "synthetic patient" label. */
  readonly name: string;
  /** A ZIP code near where the synthetic patient lives (for travel distance). */
  readonly zip: string;
  readonly radiusKm: number;
  readonly bundle: Bundle;
  /**
   * What the synthetic patient answered in the intake (Guided Fact Interview, REC-12): facts a
   * record can't state, such as "no other conditions". They still wait for confirmation.
   */
  readonly intake: readonly Candidate[];
}

const intake = (
  date: string,
  facts: Readonly<Record<string, Candidate['value']>>,
  quotes: Readonly<Record<string, string>>,
): Candidate[] =>
  Object.entries(facts).map(([id, value]) => ({
    id,
    value,
    method: 'PATIENT',
    source: { document: 'INTAKE', date, quote: quotes[id] ?? '' },
    ...(Array.isArray(value) && { complete: true }),
  }));

const ICD = 'http://hl7.org/fhir/sid/icd-10-cm';
const LOINC = 'http://loinc.org';
const RX = 'http://www.nlm.nih.gov/research/umls/rxnorm';
const SCT = 'http://snomed.info/sct';

const cc = (system: string, code: string, display: string) => ({
  coding: [{ system, code, display }],
  text: display,
});

/** UTF-8 text → base64, for DocumentReference attachments. */
function b64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

let seq = 0;
const nextId = (p: string) => `${p}-${++seq}`;

const patient = (gender: 'female' | 'male', birthDate: string): FhirResource => ({
  resourceType: 'Patient',
  id: nextId('patient'),
  gender,
  birthDate,
  name: [{ text: 'Synthetic patient' }],
});

const condition = (code: ReturnType<typeof cc>, onset: string, stage?: string): FhirResource => ({
  resourceType: 'Condition',
  id: nextId('condition'),
  clinicalStatus: cc(
    'http://terminology.hl7.org/CodeSystem/condition-clinical',
    'active',
    'Active',
  ),
  code,
  subject: { reference: 'Patient/1' },
  onsetDateTime: onset,
  ...(stage !== undefined && { stage: [{ summary: { text: stage } }] }),
});

const lab = (
  loinc: string,
  name: string,
  value: number,
  unit: string,
  date: string,
  high?: number,
): FhirResource => ({
  resourceType: 'Observation',
  id: nextId('obs'),
  status: 'final',
  category: [
    cc('http://terminology.hl7.org/CodeSystem/observation-category', 'laboratory', 'Laboratory'),
  ],
  code: cc(LOINC, loinc, name),
  subject: { reference: 'Patient/1' },
  effectiveDateTime: date,
  valueQuantity: { value, unit },
  ...(high !== undefined && { referenceRange: [{ high: { value: high, unit } }] }),
});

const ecog = (value: number, date: string): FhirResource => ({
  resourceType: 'Observation',
  id: nextId('obs'),
  status: 'final',
  code: cc(LOINC, '89247-1', 'ECOG performance status score'),
  subject: { reference: 'Patient/1' },
  effectiveDateTime: date,
  valueInteger: value,
});

const med = (rxcui: string, name: string, start: string, end?: string): FhirResource => ({
  resourceType: 'MedicationStatement',
  id: nextId('med'),
  status: end === undefined ? 'active' : 'completed',
  medicationCodeableConcept: cc(RX, rxcui, name),
  subject: { reference: 'Patient/1' },
  effectivePeriod: { start, ...(end !== undefined && { end }) },
});

const procedure = (code: ReturnType<typeof cc>, start: string, end: string): FhirResource => ({
  resourceType: 'Procedure',
  id: nextId('proc'),
  status: 'completed',
  code,
  subject: { reference: 'Patient/1' },
  performedPeriod: { start, end },
});

const document = (loinc: string, title: string, date: string, text: string): FhirResource => ({
  resourceType: 'DocumentReference',
  id: nextId('doc'),
  status: 'current',
  type: cc(LOINC, loinc, title),
  subject: { reference: 'Patient/1' },
  date: `${date}T12:00:00Z`,
  content: [{ attachment: { contentType: 'text/plain', data: b64(text), title } }],
});

const bundle = (resources: FhirResource[]): Bundle => ({
  resourceType: 'Bundle',
  type: 'collection',
  entry: resources.map((resource) => ({ resource })),
});

// ---------- Rosa: metastatic triple-negative breast cancer, HER2-low on the newest biopsy ----------

const ROSA = bundle([
  patient('female', '1979-06-14'),
  condition(
    cc(ICD, 'C50.412', 'Infiltrating ductal carcinoma of upper-outer quadrant of left breast'),
    '2024-03-12',
    'Stage IV (recurrent, metastatic)',
  ),
  condition(cc(ICD, 'C79.51', 'Secondary malignant neoplasm of bone'), '2025-02-10'),
  condition(cc(ICD, 'C78.01', 'Secondary malignant neoplasm of right lung'), '2025-02-10'),
  // Early setting (curative intent)
  med('3639', 'Doxorubicin 60 mg/m2 IV', '2024-04-08', '2024-06-03'),
  med('3002', 'Cyclophosphamide 600 mg/m2 IV', '2024-04-08', '2024-06-03'),
  med('56946', 'Paclitaxel 80 mg/m2 IV weekly', '2024-06-24', '2024-09-09'),
  // Metastatic line 1
  med('40048', 'Carboplatin AUC 2 IV', '2025-03-03', '2025-09-15'),
  med('12574', 'Gemcitabine 1000 mg/m2 IV', '2025-03-03', '2025-09-15'),
  // Metastatic line 2
  med('1045453', 'Eribulin 1.4 mg/m2 IV', '2025-10-06', '2026-10-02'),
  ecog(1, '2026-10-20'),
  lab('751-8', 'Neutrophils [#/volume] in Blood', 2.1, '10*3/uL', '2026-10-20'),
  lab('777-3', 'Platelets [#/volume] in Blood', 210, '10*3/uL', '2026-10-20'),
  lab('718-7', 'Hemoglobin [Mass/volume] in Blood', 11.4, 'g/dL', '2026-10-20'),
  lab('2164-2', 'Creatinine renal clearance', 88, 'mL/min', '2026-10-20'),
  lab('1975-2', 'Bilirubin.total [Mass/volume] in Serum', 0.72, 'mg/dL', '2026-10-20', 1.2),
  lab('1920-8', 'AST [Enzymatic activity/volume] in Serum', 27, 'U/L', '2026-10-20', 30),
  lab('1742-6', 'ALT [Enzymatic activity/volume] in Serum', 26, 'U/L', '2026-10-20', 33),
  document(
    '11526-1',
    'Surgical pathology report: left breast core biopsy',
    '2024-03-14',
    [
      'SURGICAL PATHOLOGY REPORT (synthetic)',
      'Specimen: Left breast, 2 o’clock, ultrasound-guided core biopsy.',
      'Diagnosis: Invasive ductal carcinoma, Nottingham grade 3.',
      'Estrogen receptor (ER): negative (<1% of tumor cells).',
      'Progesterone receptor (PR): negative (0%).',
      'HER2 (IHC): 0.',
      'Ki-67: 70%.',
    ].join('\n'),
  ),
  document(
    '11526-1',
    'Surgical pathology report: lung nodule biopsy',
    '2025-02-12',
    [
      'SURGICAL PATHOLOGY REPORT (synthetic)',
      'Specimen: Right lower lobe lung nodule, CT-guided core biopsy.',
      'Diagnosis: Metastatic carcinoma, consistent with breast primary.',
      'ER: negative (0%). PR: negative (0%).',
      'HER2 (IHC): 1+ (incomplete, faint membrane staining in 15% of tumor cells).',
      'Comment: HER2 status differs from the 2024 breast biopsy (IHC 0).',
    ].join('\n'),
  ),
  document(
    '51969-4',
    'Genetic counseling note',
    '2024-05-02',
    'Germline genetic testing (84-gene panel): germline BRCA1/2 negative. No pathogenic variants identified.',
  ),
  document(
    '18748-4',
    'CT chest, abdomen and pelvis',
    '2026-10-16',
    'Findings: right lower lobe nodule 2.1 cm and sclerotic lesions in T8 and the left iliac bone. Impression: measurable disease per RECIST 1.1.',
  ),
  document(
    '24590-2',
    'MRI brain with and without contrast',
    '2026-10-18',
    'Indication: staging. Impression: No evidence of intracranial metastatic disease.',
  ),
]);

// ---------- Daniel: EGFR exon 19 NSCLC on osimertinib, treated brain metastasis ----------

const DANIEL = bundle([
  patient('male', '1963-02-08'),
  condition(
    cc(ICD, 'C34.11', 'Adenocarcinoma of upper lobe of right lung'),
    '2025-01-20',
    'Stage IVB',
  ),
  condition(cc(ICD, 'C79.51', 'Secondary malignant neoplasm of bone'), '2025-01-20'),
  condition(cc(ICD, 'C78.2', 'Secondary malignant neoplasm of pleura'), '2025-01-20'),
  condition(cc(ICD, 'C79.31', 'Secondary malignant neoplasm of brain'), '2025-01-25'),
  med('1721560', 'Osimertinib 80 mg oral daily', '2025-02-01'),
  procedure(
    cc(SCT, '108290001', 'Stereotactic radiosurgery to brain metastasis'),
    '2025-02-24',
    '2025-03-01',
  ),
  ecog(1, '2026-11-03'),
  lab('777-3', 'Platelets [#/volume] in Blood', 180, '10*3/uL', '2026-11-03'),
  lab('2164-2', 'Creatinine renal clearance', 72, 'mL/min', '2026-11-03'),
  document(
    '11526-1',
    'Molecular pathology report: lung biopsy',
    '2025-01-28',
    [
      'MOLECULAR PATHOLOGY REPORT (synthetic)',
      'Diagnosis: Lung adenocarcinoma.',
      'Next-generation sequencing (tissue):',
      'EGFR exon 19 deletion (p.E746_A750del) detected.',
      'ALK rearrangement: not detected.',
      'ROS1 fusion: not detected.',
      'KRAS: not detected.',
      'PD-L1 (22C3) tumor proportion score (TPS): 5%.',
    ].join('\n'),
  ),
  document(
    '24590-2',
    'MRI brain with and without contrast',
    '2026-10-30',
    'Impression: Treated right frontal metastasis, stable post-radiosurgery. No new lesions.',
  ),
  document(
    '18748-4',
    'CT chest, abdomen and pelvis',
    '2026-10-30',
    'Impression: Enlarging right pleural-based mass (target lesion per RECIST 1.1) and new sclerotic bone lesions, consistent with progression.',
  ),
]);

// ---------- Mei: HER2-positive metastatic breast cancer after trastuzumab and pertuzumab ----------

const MEI = bundle([
  patient('female', '1974-09-03'),
  condition(
    cc(ICD, 'C50.911', 'Infiltrating duct carcinoma of right female breast'),
    '2023-05-02',
    'Stage IV',
  ),
  condition(cc(ICD, 'C78.7', 'Secondary malignant neoplasm of liver'), '2025-11-20'),
  condition(cc(ICD, 'C79.31', 'Secondary malignant neoplasm of brain'), '2025-11-20'),
  med('224905', 'Trastuzumab 6 mg/kg IV every 3 weeks', '2025-12-01', '2026-09-15'),
  med('1298944', 'Pertuzumab 420 mg IV every 3 weeks', '2025-12-01', '2026-09-15'),
  med('72962', 'Docetaxel 75 mg/m2 IV', '2025-12-01', '2026-04-10'),
  procedure(cc(SCT, '108290001', 'Stereotactic radiosurgery, brain'), '2025-12-08', '2025-12-12'),
  lab('10230-1', 'Left ventricular ejection fraction', 58, '%', '2026-06-01'),
  ecog(1, '2026-10-28'),
  document(
    '11526-1',
    'Surgical pathology report: right breast biopsy',
    '2023-05-04',
    [
      'SURGICAL PATHOLOGY REPORT (synthetic)',
      'Diagnosis: Invasive ductal carcinoma, grade 2.',
      'ER: positive (85%). PR: negative (<1%).',
      'HER2 (IHC): 3+.',
    ].join('\n'),
  ),
  document(
    '24590-2',
    'MRI brain with and without contrast',
    '2026-10-02',
    'Impression: Two treated metastases, stable. No new intracranial lesions.',
  ),
]);

export const SAMPLE_PATIENTS: readonly SamplePatient[] = [
  {
    id: 'rosa',
    name: 'Rosa',
    zip: '43210',
    radiusKm: 400,
    bundle: ROSA,
    intake: intake(
      '2026-11-10',
      { pregnancy_status: 'NOT_PREGNANT', conditions: [], allergies: [] },
      {
        pregnancy_status: 'I am not pregnant.',
        conditions: 'No other health conditions.',
        allergies: 'No allergies to medicines.',
      },
    ),
  },
  {
    id: 'daniel',
    name: 'Daniel',
    zip: '02115',
    radiusKm: 400,
    bundle: DANIEL,
    intake: intake(
      '2026-11-08',
      { pregnancy_status: 'NOT_APPLICABLE', conditions: [], allergies: ['CONTRAST_MEDIA'] },
      {
        pregnancy_status: 'Does not apply.',
        conditions: 'No other health conditions.',
        allergies: 'Allergic to CT contrast dye (hives).',
      },
    ),
  },
  {
    id: 'mei',
    name: 'Mei',
    zip: '94143',
    radiusKm: 400,
    bundle: MEI,
    intake: intake(
      '2026-11-05',
      { pregnancy_status: 'NOT_PREGNANT', conditions: [], allergies: [], measurable_disease: true },
      {
        pregnancy_status: 'I am not pregnant.',
        conditions: 'No other health conditions.',
        allergies: 'No allergies to medicines.',
        measurable_disease: 'My oncologist said the liver spots can be measured on scans.',
      },
    ),
  },
];

export function samplePatient(id: string): SamplePatient | undefined {
  return SAMPLE_PATIENTS.find((s) => s.id === id);
}
