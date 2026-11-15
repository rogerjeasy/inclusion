// Deterministic FHIR R4 mapper (architecture §6.1 "Deterministic mappers", REC-03/REC-04/REC-05):
// a bundle of the patient's own records → fact candidates, each with its source and a quote. It
// runs on the device for every records source (patient-portal connect, file import, sample
// patients). Codes first (ICD-10-CM, SNOMED CT, LOINC, RxNorm), then careful text fallbacks.
// Free-text documents go through the Pathology Lens rules (notes/patterns.ts). Nothing here is
// ever sent anywhere; every candidate still needs the patient's confirmation.
import type {
  AllergyIntolerance,
  Bundle,
  CodeableConcept,
  Condition,
  DiagnosticReport,
  DocumentReference,
  FhirResource,
  MedicationAdministration,
  MedicationRequest,
  MedicationStatement,
  Observation,
  Patient,
  Procedure,
} from 'fhir/r4';
import type { IsoDate } from '../domain';
import { findDrug } from './drugs';
import type { Candidate, DocumentKind, FactSource } from './facts';
import { reconstruct, timelineCandidates, type MedicationCourse, type Timeline } from './lines';
import { readNote, type NoteDoc } from './notes/patterns';

export interface FhirImport {
  readonly candidates: readonly Candidate[];
  /** Free-text documents found, for the on-device Pathology Lens model pass. */
  readonly notes: readonly NoteDoc[];
  readonly timeline: Timeline;
  readonly counts: Readonly<Record<string, number>>;
}

export class FhirInputError extends Error {
  constructor(readonly code: 'NOT_JSON' | 'NOT_FHIR' | 'EMPTY') {
    super(code);
    this.name = 'FhirInputError';
  }
}

const date10 = (s: string | undefined): IsoDate | undefined =>
  s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : undefined;

const textOf = (cc: CodeableConcept | undefined): string =>
  cc?.text ?? cc?.coding?.find((c) => c.display)?.display ?? '';

const codesOf = (cc: CodeableConcept | undefined, system: RegExp): string[] =>
  (cc?.coding ?? [])
    .filter((c) => c.system && system.test(c.system) && c.code)
    .map((c) => c.code as string);

const ICD10 = /icd-?10/i;
const SNOMED = /snomed/i;
const LOINC = /loinc/i;
const RXNORM = /rxnorm/i;

const ref = (r: FhirResource): string | undefined =>
  r.id ? `${r.resourceType}/${r.id}` : undefined;

function src(
  document: DocumentKind,
  r: FhirResource,
  quote: string,
  d?: string,
  title?: string,
): FactSource {
  const id = ref(r);
  return {
    document,
    quote,
    ...(d !== undefined && { date: d }),
    ...(title !== undefined && title !== '' && { title }),
    ...(id !== undefined && { ref: id }),
  };
}

// ---------- Patient ----------

export function ageOn(birth: IsoDate, now: IsoDate): number {
  const [by, bm, bd] = birth.split('-').map(Number) as [number, number, number];
  const [ny, nm, nd] = now.split('-').map(Number) as [number, number, number];
  return ny - by - (nm < bm || (nm === bm && nd < bd) ? 1 : 0);
}

function mapPatient(p: Patient, now: IsoDate): Candidate[] {
  const out: Candidate[] = [];
  const birth = date10(p.birthDate);
  if (birth) {
    out.push({
      id: 'age_years',
      value: ageOn(birth, now),
      method: 'DETERMINISTIC',
      source: src('DEMOGRAPHICS', p, `birthDate: ${p.birthDate}`),
    });
  }
  if (p.gender === 'female' || p.gender === 'male') {
    out.push({
      id: 'sex_at_birth',
      value: p.gender === 'female' ? 'FEMALE' : 'MALE',
      method: 'DETERMINISTIC',
      source: src('DEMOGRAPHICS', p, `gender: ${p.gender}`),
    });
  }
  return out;
}

// ---------- Conditions ----------

type Primary = 'BREAST' | 'NSCLC';

function primaryOf(c: Condition): Primary | undefined {
  const icd = codesOf(c.code, ICD10);
  if (icd.some((x) => /^C50/i.test(x))) return 'BREAST';
  if (icd.some((x) => /^C34/i.test(x))) return 'NSCLC';
  const sct = codesOf(c.code, SNOMED);
  if (sct.some((x) => ['254837009', '372064008', '408643008', '1157144003'].includes(x)))
    return 'BREAST';
  if (sct.some((x) => ['254637007', '1078281000119106', '424132000', '35917007'].includes(x)))
    return 'NSCLC';
  const t = textOf(c.code).toLowerCase();
  if (/secondary|metasta(?:sis|ses|tic) (?:to|of)/.test(t)) return undefined;
  if (/breast/.test(t) && /cancer|carcinoma|neoplasm|malignan/.test(t)) return 'BREAST';
  if (
    /non[- ]?small[- ]cell|nsclc|lung adenocarcinoma|squamous cell carcinoma of (?:the )?lung/.test(
      t,
    )
  )
    return 'NSCLC';
  return undefined;
}

const HISTOLOGY: readonly [RegExp, string][] = [
  [/lobular/i, 'LOBULAR'],
  [/ductal/i, 'DUCTAL'],
  [/large[- ]cell/i, 'LARGE_CELL'],
  [/squamous/i, 'SQUAMOUS'],
  [/adenocarcinoma/i, 'ADENOCARCINOMA'],
];

const STAGE = /\bstage\s*(IV[ABC]?|III\s?[ABC]|II[AB]?|I[AB]?)\b/i;

const MET_ICD: readonly [RegExp, string][] = [
  [/^C79\.5/, 'BONE'],
  [/^C78\.7/, 'LIVER'],
  [/^C78\.0/, 'LUNG'],
  [/^C78\.2/, 'PLEURA'],
  [/^C79\.31/, 'BRAIN'],
  [/^C79\.32/, 'LEPTOMENINGES'],
  [/^C79\.4/, 'BRAIN'],
  [/^C77/, 'DISTANT_LYMPH_NODES'],
  [/^C79\.7/, 'ADRENAL'],
  [/^C79\.2/, 'SKIN_SOFT_TISSUE'],
];

const MET_TEXT: readonly [RegExp, string][] = [
  [/\bbone|osseous|skeletal/i, 'BONE'],
  [/\bliver|hepatic/i, 'LIVER'],
  [/\bpleura/i, 'PLEURA'],
  [/\blepto ?mening/i, 'LEPTOMENINGES'],
  [/\bbrain|cerebr|intracranial/i, 'BRAIN'],
  [/\blymph node/i, 'DISTANT_LYMPH_NODES'],
  [/\badrenal/i, 'ADRENAL'],
  [/\bskin|soft tissue/i, 'SKIN_SOFT_TISSUE'],
  [/\blung|pulmonary/i, 'LUNG'],
];

function metSiteOf(c: Condition): string | undefined {
  for (const code of codesOf(c.code, ICD10))
    for (const [re, site] of MET_ICD) if (re.test(code)) return site;
  const t = textOf(c.code);
  if (!/secondary|metasta/i.test(t)) return undefined;
  for (const [re, site] of MET_TEXT) if (re.test(t)) return site;
  return 'OTHER';
}

const COMORBID: readonly [RegExp, RegExp, string][] = [
  [/^(B20|Z21)/, /\bHIV\b/i, 'HIV'],
  [/^(B16|B18\.[01]|B19\.1)/, /hepatitis b/i, 'HEPATITIS_B'],
  [/^(B17\.1|B18\.2|B19\.2)/, /hepatitis c/i, 'HEPATITIS_C'],
  [
    /^J84/,
    /interstitial lung disease|pneumonitis|pulmonary fibrosis/i,
    'INTERSTITIAL_LUNG_DISEASE',
  ],
  [/^Z94/, /transplant/i, 'ORGAN_TRANSPLANT'],
  [/^(I50|I21|I22)/, /heart failure|myocardial infarction/i, 'CARDIAC_DISEASE_SIGNIFICANT'],
];

const isActive = (c: Condition): boolean => {
  const s = c.clinicalStatus?.coding?.[0]?.code;
  return s === undefined || s === 'active' || s === 'recurrence' || s === 'relapse';
};

interface ConditionFacts {
  candidates: Candidate[];
  metastaticSince?: IsoDate;
}

function mapConditions(conditions: readonly Condition[]): ConditionFacts {
  const out: Candidate[] = [];
  const metSites: { site: string; c: Condition; quote: string; d?: IsoDate }[] = [];
  const comorbid: { value: string; c: Condition; quote: string }[] = [];
  // Metastatic since: the first secondary-neoplasm entry; failing that, a stage IV primary's onset
  // (de novo metastatic). A primary's onset is the first diagnosis, often years before recurrence.
  let metOnset: IsoDate | undefined;
  let stageIvOnset: IsoDate | undefined;
  const earliest = (d: IsoDate | undefined) => {
    if (d && (metOnset === undefined || d < metOnset)) metOnset = d;
  };

  for (const c of conditions) {
    const label = textOf(c.code);
    const when = date10(c.onsetDateTime) ?? date10(c.recordedDate);
    const primary = primaryOf(c);
    if (primary) {
      out.push({
        id: 'primary_cancer',
        value: primary,
        method: 'DETERMINISTIC',
        source: src('DIAGNOSIS', c, label, when),
      });
      if (when)
        out.push({
          id: 'diagnosis_date',
          value: when,
          method: 'DETERMINISTIC',
          source: src('DIAGNOSIS', c, label, when),
        });
      const hist = HISTOLOGY.find(([re]) => re.test(label));
      if (hist) {
        const breast = primary === 'BREAST';
        const v = breast
          ? ['DUCTAL', 'LOBULAR'].includes(hist[1])
            ? hist[1]
            : 'OTHER_BREAST'
          : ['DUCTAL', 'LOBULAR'].includes(hist[1])
            ? 'OTHER_LUNG'
            : hist[1];
        out.push({
          id: 'histology',
          value: v,
          method: 'DETERMINISTIC',
          source: src('DIAGNOSIS', c, label, when),
        });
      }
      for (const s of c.stage ?? []) {
        const st = textOf(s.summary);
        const m = STAGE.exec(st);
        if (!m) continue;
        const raw = (m[1] as string).toUpperCase().replace(/\s/g, '');
        const stage = raw.startsWith('IV')
          ? 'IV'
          : raw.startsWith('III')
            ? raw
            : raw.startsWith('II')
              ? 'II'
              : 'I';
        if (['I', 'II', 'IIIA', 'IIIB', 'IIIC', 'IV'].includes(stage)) {
          out.push({
            id: 'stage',
            value: stage,
            method: 'DETERMINISTIC',
            source: src('DIAGNOSIS', c, st, when),
          });
          if (stage === 'IV' && when) stageIvOnset = when;
        }
      }
      continue;
    }
    const site = metSiteOf(c);
    if (site) {
      metSites.push({ site, c, quote: label, ...(when !== undefined && { d: when }) });
      earliest(when);
      continue;
    }
    if (!isActive(c)) continue;
    const icd = codesOf(c.code, ICD10);
    const hit = COMORBID.find(([code, text]) => icd.some((x) => code.test(x)) || text.test(label));
    if (hit) comorbid.push({ value: hit[2], c, quote: label });
  }

  if (metSites.length > 0) {
    const first = metSites[0] as (typeof metSites)[number];
    out.push({
      id: 'metastatic_sites',
      value: [...new Set(metSites.map((m) => m.site))],
      method: 'DETERMINISTIC',
      // A problem list is rarely a complete staging inventory: the patient confirms completeness.
      complete: false,
      source: src('DIAGNOSIS', first.c, metSites.map((m) => m.quote).join('; '), first.d),
    });
    const brain = metSites.find((m) => m.site === 'BRAIN');
    if (!brain) {
      // Stage IV without brain metastases on the list says nothing about the brain: no fact.
    }
  }
  if (comorbid.length > 0) {
    const first = comorbid[0] as (typeof comorbid)[number];
    out.push({
      id: 'conditions',
      value: [...new Set(comorbid.map((x) => x.value))],
      method: 'DETERMINISTIC',
      complete: false,
      source: src('DIAGNOSIS', first.c, comorbid.map((x) => x.quote).join('; ')),
    });
  }
  const metastaticSince = metOnset ?? stageIvOnset;
  return { candidates: out, ...(metastaticSince !== undefined && { metastaticSince }) };
}

// ---------- Observations ----------

interface LabRule {
  readonly id: string;
  readonly loinc: readonly string[];
  /** Fallback when the code is missing: the observation's name. */
  readonly name: RegExp;
  readonly convert?: (value: number, unit: string, high?: number) => number | undefined;
}

const xUln = (v: number, _u: string, high?: number) =>
  high && high > 0 ? Math.round((v / high) * 100) / 100 : undefined;
const per10e9 = (v: number, unit: string) => {
  const u = unit.replace(/\s/g, '').toLowerCase();
  if (/^(10\*3|10\^3|k|thou)\/(ul|mm3|µl)$/.test(u) || /^10\^?9\/l$/.test(u) || u === '10*9/l')
    return v;
  if (/^(cells)?\/(ul|mm3|µl)$/.test(u)) return Math.round((v / 1000) * 100) / 100;
  return v;
};
const gPerDl = (v: number, unit: string) => (/g\/l$/i.test(unit) && !/dl/i.test(unit) ? v / 10 : v);

const LABS: readonly LabRule[] = [
  { id: 'ecog', loinc: ['89247-1', '89262-0'], name: /\becog\b|performance status/i },
  {
    id: 'lvef_percent',
    loinc: ['10230-1', '18043-0', '8806-2'],
    name: /ejection fraction|\blvef\b/i,
  },
  {
    id: 'anc',
    loinc: ['751-8', '26499-4', '753-4'],
    name: /absolute neutrophil|\banc\b/i,
    convert: per10e9,
  },
  {
    id: 'platelets',
    loinc: ['777-3', '26515-7'],
    name: /platelet/i,
    convert: (v, u) => Math.round(per10e9(v, u)),
  },
  { id: 'hemoglobin', loinc: ['718-7'], name: /hemoglobin|haemoglobin/i, convert: gPerDl },
  { id: 'creatinine_clearance', loinc: ['2164-2', '33558-8'], name: /creatinine clearance/i },
  {
    id: 'estimated_gfr',
    loinc: ['33914-3', '62238-1', '98979-8', '48642-3', '48643-1'],
    name: /\begfr\b|glomerular filtration/i,
  },
  {
    id: 'bilirubin_x_uln',
    loinc: ['1975-2'],
    name: /total bilirubin|bilirubin,? total/i,
    convert: xUln,
  },
  {
    id: 'ast_x_uln',
    loinc: ['1920-8'],
    name: /\bast\b|aspartate aminotransferase/i,
    convert: xUln,
  },
  { id: 'alt_x_uln', loinc: ['1742-6'], name: /\balt\b|alanine aminotransferase/i, convert: xUln },
  {
    id: 'pdl1_tps_percent',
    loinc: ['85147-7', '83052-1'],
    name: /pd-?l1.*(tps|tumou?r proportion)/i,
  },
];

function numericValue(o: Observation): { v: number; unit: string; text: string } | undefined {
  if (o.valueQuantity?.value !== undefined) {
    const unit = o.valueQuantity.unit ?? o.valueQuantity.code ?? '';
    return {
      v: o.valueQuantity.value,
      unit,
      text: `${o.valueQuantity.value}${unit ? ` ${unit}` : ''}`,
    };
  }
  if (o.valueInteger !== undefined)
    return { v: o.valueInteger, unit: '', text: String(o.valueInteger) };
  const s = o.valueString ?? textOf(o.valueCodeableConcept);
  const m = /(-?\d+(?:\.\d+)?)/.exec(s);
  return m ? { v: Number(m[1]), unit: '', text: s } : undefined;
}

function mapObservation(o: Observation): Candidate[] {
  if (o.status === 'entered-in-error' || o.status === 'cancelled') return [];
  const name = textOf(o.code);
  const loinc = codesOf(o.code, LOINC);
  const when = date10(o.effectiveDateTime) ?? date10(o.effectivePeriod?.start) ?? date10(o.issued);
  const rule =
    LABS.find((r) => r.loinc.some((c) => loinc.includes(c))) ??
    (loinc.length === 0 ? LABS.find((r) => r.name.test(name)) : undefined);
  if (rule) {
    const n = numericValue(o);
    if (!n) return [];
    const high = o.referenceRange?.[0]?.high?.value;
    const value = rule.convert ? rule.convert(n.v, n.unit, high) : n.v;
    if (value === undefined || !Number.isFinite(value)) return [];
    return [
      {
        id: rule.id,
        value: rule.id === 'ecog' || rule.id === 'pdl1_tps_percent' ? Math.round(value) : value,
        method: 'DETERMINISTIC',
        source: src('LAB_RESULT', o, `${name}: ${n.text}`, when),
        ...(when !== undefined && { observedAt: when }),
      },
    ];
  }
  // Biomarker results recorded as text ("HER2 IHC: 1+"): read with the Pathology Lens rules.
  const valueText = o.valueString ?? textOf(o.valueCodeableConcept);
  if (!valueText) return [];
  return readNote({
    text: `${name}: ${valueText}`,
    document: 'LAB_RESULT',
    ...(name && { title: name }),
    ...(when !== undefined && { date: when }),
    ...(ref(o) !== undefined && { ref: ref(o) as string }),
  });
}

// ---------- Medications ----------

type MedResource = MedicationStatement | MedicationRequest | MedicationAdministration;

function courseOf(r: MedResource): MedicationCourse | undefined {
  if (r.status === 'entered-in-error' || r.status === 'cancelled' || r.status === 'not-taken')
    return undefined;
  const cc = r.medicationCodeableConcept;
  const label = textOf(cc) || r.medicationReference?.display || '';
  const drug = findDrug(label, codesOf(cc, RXNORM)[0]);
  if (!drug) return undefined;
  let start: string | undefined;
  let end: string | undefined;
  if (r.resourceType === 'MedicationStatement') {
    start =
      date10(r.effectivePeriod?.start) ?? date10(r.effectiveDateTime) ?? date10(r.dateAsserted);
    end = date10(r.effectivePeriod?.end);
  } else if (r.resourceType === 'MedicationRequest') {
    start = date10(r.dispenseRequest?.validityPeriod?.start) ?? date10(r.authoredOn);
    end = date10(r.dispenseRequest?.validityPeriod?.end);
  } else {
    start = date10(r.effectivePeriod?.start) ?? date10(r.effectiveDateTime);
    end = date10(r.effectivePeriod?.end) ?? date10(r.effectiveDateTime);
  }
  if (!start) return undefined;
  const id = ref(r);
  return {
    drug,
    label,
    start,
    ...(end !== undefined && { end }),
    ...(r.status === 'active' && { active: true }),
    ...(id !== undefined && { ref: id }),
  };
}

/** Administrations of the same drug collapse into one course from first to last dose. */
function collapse(courses: readonly MedicationCourse[]): MedicationCourse[] {
  const byDrug = new Map<string, MedicationCourse[]>();
  for (const c of courses) byDrug.set(c.drug.name, [...(byDrug.get(c.drug.name) ?? []), c]);
  const out: MedicationCourse[] = [];
  for (const cs of byDrug.values()) {
    const sorted = [...cs].sort((a, b) => a.start.localeCompare(b.start));
    let cur: MedicationCourse | undefined;
    for (const c of sorted) {
      const curEnd = cur?.end ?? cur?.start;
      // A gap of more than 90 days is a new course (a rechallenge is a new regimen).
      if (cur && curEnd && Date.parse(c.start) - Date.parse(curEnd) <= 90 * 86_400_000) {
        const ends = [cur.end ?? cur.start, c.end ?? c.start].sort();
        cur = {
          ...cur,
          end: ends[1] as string,
          ...((cur.active === true || c.active === true) && { active: true }),
        };
      } else {
        if (cur) out.push(cur);
        cur = c;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

// ---------- Procedures and allergies ----------

const RADIATION = /radiation|radiotherapy|\bsbrt\b|\bsrs\b|stereotactic|irradiation|gamma knife/i;

function mapProcedures(procs: readonly Procedure[]): Candidate[] {
  const rad = procs
    .filter((p) => p.status !== 'entered-in-error' && p.status !== 'not-done')
    .filter((p) => codesOf(p.code, SNOMED).includes('108290001') || RADIATION.test(textOf(p.code)))
    .map((p) => ({
      p,
      d:
        date10(p.performedPeriod?.end) ??
        date10(p.performedDateTime) ??
        date10(p.performedPeriod?.start),
    }))
    .sort((a, b) => (b.d ?? '').localeCompare(a.d ?? ''));
  const latest = rad[0];
  if (!latest) return [];
  const quote = textOf(latest.p.code);
  const out: Candidate[] = [
    {
      id: 'prior_radiation',
      value: true,
      method: 'DETERMINISTIC',
      source: src('PROCEDURE', latest.p, quote, latest.d),
    },
  ];
  if (latest.d)
    out.push({
      id: 'last_radiation_date',
      value: latest.d,
      method: 'DETERMINISTIC',
      source: src('PROCEDURE', latest.p, quote, latest.d),
    });
  return out;
}

function mapAllergies(list: readonly AllergyIntolerance[]): Candidate[] {
  const members = new Set<string>();
  const quotes: string[] = [];
  let first: AllergyIntolerance | undefined;
  for (const a of list) {
    if (
      a.verificationStatus?.coding?.[0]?.code === 'refuted' ||
      a.verificationStatus?.coding?.[0]?.code === 'entered-in-error'
    )
      continue;
    const t = textOf(a.code);
    if (!t) continue;
    const drug = findDrug(t);
    let m = 'OTHER';
    if (/contrast|iodin|gadolin/i.test(t)) m = 'CONTRAST_MEDIA';
    else if (drug?.classes.includes('PLATINUM')) m = 'PLATINUM';
    else if (drug?.classes.includes('TAXANE')) m = 'TAXANE';
    else if (/mab\b/i.test(t) || /monoclonal/i.test(t)) m = 'MONOCLONAL_ANTIBODY';
    members.add(m);
    quotes.push(t);
    first ??= a;
  }
  if (!first) return [];
  return [
    {
      id: 'allergies',
      value: [...members],
      method: 'DETERMINISTIC',
      complete: false,
      source: src('ALLERGY', first, quotes.join('; ')),
    },
  ];
}

// ---------- Documents ----------

function decodeBase64(data: string): string | undefined {
  try {
    const bin = atob(data);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return undefined;
  }
}

function kindOf(title: string, codes: readonly string[]): DocumentKind {
  if (
    codes.some((c) => ['11526-1', '60567-5', '22637-3', '33717-0'].includes(c)) ||
    /patholog|biopsy|surgical specimen|immunohisto/i.test(title)
  )
    return 'PATHOLOGY_REPORT';
  if (
    codes.some((c) => ['18748-4', '24627-2', '24590-2'].includes(c)) ||
    /\b(ct|mri|pet|x-ray|imaging|radiology|scan|echocardiogra)/i.test(title)
  )
    return 'IMAGING_REPORT';
  return 'CLINICAL_NOTE';
}

function noteFromAttachments(
  r: DocumentReference | DiagnosticReport,
  attachments: readonly { contentType?: string | undefined; data?: string | undefined }[],
  title: string,
  when: IsoDate | undefined,
  codes: readonly string[],
): NoteDoc[] {
  const out: NoteDoc[] = [];
  for (const a of attachments) {
    if (!a.data) continue;
    if (a.contentType && !/^text\/|json|xml/i.test(a.contentType)) continue;
    const raw = decodeBase64(a.data);
    if (!raw) continue;
    const text = /html|xml/i.test(a.contentType ?? '')
      ? raw.replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ')
      : raw;
    const id = ref(r);
    out.push({
      text,
      document: kindOf(title, codes),
      ...(title && { title }),
      ...(when !== undefined && { date: when }),
      ...(id !== undefined && { ref: id }),
    });
  }
  return out;
}

function documentNotes(r: DocumentReference | DiagnosticReport): NoteDoc[] {
  if (r.resourceType === 'DocumentReference') {
    if (r.status === 'entered-in-error') return [];
    const title = textOf(r.type) || r.description || '';
    const when = date10(r.date) ?? date10(r.context?.period?.start);
    return noteFromAttachments(
      r,
      r.content.map((c) => c.attachment),
      title,
      when,
      codesOf(r.type, LOINC),
    );
  }
  if (r.status === 'entered-in-error' || r.status === 'cancelled') return [];
  const title = textOf(r.code);
  const when = date10(r.effectiveDateTime) ?? date10(r.issued);
  const notes = noteFromAttachments(r, r.presentedForm ?? [], title, when, codesOf(r.code, LOINC));
  if (r.conclusion) {
    const id = ref(r);
    notes.push({
      text: r.conclusion,
      document: kindOf(title, codesOf(r.code, LOINC)),
      ...(title && { title }),
      ...(when !== undefined && { date: when }),
      ...(id !== undefined && { ref: id }),
    });
  }
  return notes;
}

// ---------- Entry points ----------

/** Accepts a Bundle, a single resource, or an array of resources. */
export function resourcesOf(json: unknown): FhirResource[] {
  if (Array.isArray(json)) return json.filter(isResource);
  if (!isResource(json)) throw new FhirInputError('NOT_FHIR');
  if (json.resourceType === 'Bundle') {
    return ((json as Bundle).entry ?? []).map((e) => e.resource).filter(isResource);
  }
  return [json];
}

function isResource(x: unknown): x is FhirResource {
  return (
    typeof x === 'object' &&
    x !== null &&
    typeof (x as { resourceType?: unknown }).resourceType === 'string'
  );
}

export function parseFhirText(text: string): FhirResource[] {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    // NDJSON (one resource per line), as bulk exports and some portals deliver.
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    try {
      json = lines.map((l) => JSON.parse(l) as unknown);
    } catch {
      throw new FhirInputError('NOT_JSON');
    }
  }
  const resources = resourcesOf(json);
  if (resources.length === 0) throw new FhirInputError('EMPTY');
  return resources;
}

/** Maps the patient's resources to fact candidates. `now` is the device's date (for age). */
export function mapFhir(resources: readonly FhirResource[], now: IsoDate): FhirImport {
  const counts: Record<string, number> = {};
  for (const r of resources) counts[r.resourceType] = (counts[r.resourceType] ?? 0) + 1;
  const of = <T extends FhirResource['resourceType']>(t: T) =>
    resources.filter((r): r is Extract<FhirResource, { resourceType: T }> => r.resourceType === t);

  const candidates: Candidate[] = [];
  const patient = of('Patient')[0];
  if (patient) candidates.push(...mapPatient(patient, now));
  const cond = mapConditions(of('Condition'));
  candidates.push(...cond.candidates);
  for (const o of of('Observation')) candidates.push(...mapObservation(o));
  candidates.push(...mapProcedures(of('Procedure')));
  candidates.push(...mapAllergies(of('AllergyIntolerance')));

  const courses = collapse(
    [...of('MedicationStatement'), ...of('MedicationRequest'), ...of('MedicationAdministration')]
      .map(courseOf)
      .filter((c): c is MedicationCourse => c !== undefined),
  );
  const timeline = reconstruct(courses, cond.metastaticSince);
  candidates.push(...timelineCandidates(timeline, now));

  const notes = [...of('DocumentReference'), ...of('DiagnosticReport')].flatMap(documentNotes);
  for (const n of notes) candidates.push(...readNote(n));

  return { candidates, notes, timeline, counts };
}
