// Results Before the Call: the public table of tests (RBC-01). Each entry is public knowledge only:
// a test's id, its LOINC codes, the facts-onc-1 fact it fills (if any) and the group its trial rules
// belong to. Nothing here is about a patient. The Kotlin and Swift ports carry the same table, and the
// conformance vectors in packages/conformance/results check that all three agree.

/** The group a test's trial rules belong to ("4 trials' blood-count rules now pass"). */
export type TestCategory =
  'BLOOD_COUNT' | 'KIDNEY' | 'LIVER' | 'HEART' | 'TUMOR_MARKER' | 'IMAGING' | 'PATHOLOGY';

export interface PublicTest {
  readonly id: string;
  readonly category: TestCategory;
  /** LOINC codes (public). Imaging and pathology report kinds have their document codes. */
  readonly loinc: readonly string[];
  /** The facts-onc-1 fact a value of this test fills, when the trial engine reads it. */
  readonly fact?: string;
  /** A short label used across languages (ANC, CEA, CT). */
  readonly abbr: string;
  /** The test's public English name: the only words about it a cloud model may ever see. */
  readonly name: string;
}

export const PUBLIC_TESTS: readonly PublicTest[] = [
  {
    id: 'anc',
    abbr: 'ANC',
    category: 'BLOOD_COUNT',
    loinc: ['751-8', '26499-4', '753-4'],
    fact: 'anc',
    name: 'absolute neutrophil count (ANC)',
  },
  {
    id: 'platelets',
    abbr: 'PLT',
    category: 'BLOOD_COUNT',
    loinc: ['777-3', '26515-7'],
    fact: 'platelets',
    name: 'platelet count',
  },
  {
    id: 'hemoglobin',
    abbr: 'Hb',
    category: 'BLOOD_COUNT',
    loinc: ['718-7'],
    fact: 'hemoglobin',
    name: 'hemoglobin',
  },
  {
    id: 'wbc',
    abbr: 'WBC',
    category: 'BLOOD_COUNT',
    loinc: ['6690-2', '26464-8'],
    name: 'white blood cell count (WBC)',
  },
  {
    id: 'creatinine_clearance',
    abbr: 'CrCl',
    category: 'KIDNEY',
    loinc: ['2164-2', '33558-8'],
    fact: 'creatinine_clearance',
    name: 'creatinine clearance',
  },
  {
    id: 'egfr_kidney',
    abbr: 'eGFR',
    category: 'KIDNEY',
    loinc: ['33914-3', '62238-1', '98979-8', '48642-3', '48643-1'],
    fact: 'estimated_gfr',
    name: 'estimated glomerular filtration rate (eGFR)',
  },
  { id: 'creatinine', abbr: 'Cr', category: 'KIDNEY', loinc: ['2160-0'], name: 'serum creatinine' },
  {
    id: 'bilirubin',
    abbr: 'TBil',
    category: 'LIVER',
    loinc: ['1975-2'],
    fact: 'bilirubin_x_uln',
    name: 'total bilirubin',
  },
  {
    id: 'ast',
    abbr: 'AST',
    category: 'LIVER',
    loinc: ['1920-8'],
    fact: 'ast_x_uln',
    name: 'aspartate aminotransferase (AST)',
  },
  {
    id: 'alt',
    abbr: 'ALT',
    category: 'LIVER',
    loinc: ['1742-6'],
    fact: 'alt_x_uln',
    name: 'alanine aminotransferase (ALT)',
  },
  {
    id: 'lvef',
    abbr: 'LVEF',
    category: 'HEART',
    loinc: ['10230-1', '18043-0', '8806-2'],
    fact: 'lvef_percent',
    name: 'left ventricular ejection fraction (LVEF)',
  },
  {
    id: 'cea',
    abbr: 'CEA',
    category: 'TUMOR_MARKER',
    loinc: ['2039-6'],
    name: 'carcinoembryonic antigen (CEA)',
  },
  {
    id: 'ca153',
    abbr: 'CA 15-3',
    category: 'TUMOR_MARKER',
    loinc: ['6875-9'],
    name: 'cancer antigen 15-3 (CA 15-3)',
  },
  {
    id: 'ca2729',
    abbr: 'CA 27.29',
    category: 'TUMOR_MARKER',
    loinc: ['17842-6'],
    name: 'cancer antigen 27.29 (CA 27.29)',
  },
  { id: 'ct', abbr: 'CT', category: 'IMAGING', loinc: ['18748-4', '24627-2'], name: 'CT scan' },
  { id: 'mri', abbr: 'MRI', category: 'IMAGING', loinc: ['24590-2'], name: 'MRI scan' },
  { id: 'pet', abbr: 'PET', category: 'IMAGING', loinc: ['44136-0'], name: 'PET scan' },
  {
    id: 'pathology',
    abbr: 'Path',
    category: 'PATHOLOGY',
    loinc: ['11526-1', '60567-5', '22637-3', '33717-0'],
    name: 'pathology report',
  },
];

export type PublicTestId = string;

const BY_ID = new Map(PUBLIC_TESTS.map((t) => [t.id, t]));

export const publicTest = (id: string): PublicTest | undefined => BY_ID.get(id);

/** The lab test a LOINC code belongs to (labs only, not report kinds). */
export function testForLoinc(codes: readonly string[]): PublicTest | undefined {
  return PUBLIC_TESTS.find(
    (t) =>
      t.category !== 'IMAGING' &&
      t.category !== 'PATHOLOGY' &&
      t.loinc.some((c) => codes.includes(c)),
  );
}

/** The test whose value fills a fact (anc → the ANC test). */
export const testForFact = (fact: string): PublicTest | undefined =>
  PUBLIC_TESTS.find((t) => t.fact === fact);
