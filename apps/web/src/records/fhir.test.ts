import { describe, expect, it } from 'vitest';
import { engineFacts, confirmAll, forge } from './facts';
import { FhirInputError, mapFhir, parseFhirText } from './fhir';
import { reconstruct, mergeWithNext, setSetting, splitCourse } from './lines';
import { findDrug, searchDrugs } from './drugs';
import { readNote } from './notes/patterns';
import { SAMPLE_PATIENTS, samplePatient } from './samples';

const NOW = '2026-11-15';
const AT = `${NOW}T10:00:00Z`;

function factsOf(id: string) {
  const s = samplePatient(id);
  if (!s) throw new Error(id);
  const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), NOW);
  const store = forge({}, imp.candidates, AT);
  return { imp, store, facts: engineFacts(confirmAll(store, AT)) };
}

describe('sample patients through the FHIR mapper', () => {
  it('Rosa: TNBC, HER2-low on the newest biopsy with the older value as a conflict', () => {
    const { store, facts, imp } = factsOf('rosa');
    expect(facts.age_years?.value).toBe(47);
    expect(facts.sex_at_birth?.value).toBe('FEMALE');
    expect(facts.primary_cancer?.value).toBe('BREAST');
    expect(facts.stage?.value).toBe('IV');
    expect(facts.histology?.value).toBe('DUCTAL');
    expect(facts.er_status?.value).toBe('NEGATIVE');
    expect(facts.pr_status?.value).toBe('NEGATIVE');
    expect(store.her2_status?.value).toBe('LOW');
    expect(store.her2_status?.source.quote).toContain('1+');
    expect(store.her2_status?.conflicts?.[0]?.value).toBe('NEGATIVE');
    // Conflicts are not auto-confirmed.
    expect(facts.her2_status).toBeUndefined();
    expect(facts.germline_brca?.value).toBe('NEGATIVE');
    expect(facts.brain_mets_status?.value).toBe('NONE');
    expect(facts.measurable_disease?.value).toBe(true);
    expect(facts.metastatic_sites?.value).toEqual(['BONE', 'LUNG']);
    expect(imp.timeline.metastaticLines).toBe(2);
    expect(facts.prior_lines_metastatic?.value).toBe(2);
    expect(facts.last_chemotherapy_date?.value).toBe('2026-10-02');
    expect(facts.ecog).toEqual({ value: 1, observedAt: '2026-10-20' });
    expect(facts.bilirubin_x_uln?.value).toBe(0.6);
    expect(facts.prior_therapy_classes?.value).toEqual(
      expect.arrayContaining(['ANTHRACYCLINE', 'TAXANE', 'PLATINUM', 'ANTIMETABOLITE']),
    );
  });

  it('Daniel: EGFR exon 19 on osimertinib, treated stable brain metastasis, prior radiation', () => {
    const { facts, imp } = factsOf('daniel');
    expect(facts.primary_cancer?.value).toBe('NSCLC');
    expect(facts.histology?.value).toBe('ADENOCARCINOMA');
    expect(facts.stage?.value).toBe('IV');
    expect(facts.egfr_status?.value).toBe('EXON19_DEL');
    expect(facts.alk_status?.value).toBe('NOT_DETECTED');
    expect(facts.ros1_status?.value).toBe('NOT_DETECTED');
    expect(facts.pdl1_tps_percent?.value).toBe(5);
    expect(facts.brain_mets_status?.value).toBe('TREATED_STABLE');
    expect(facts.prior_radiation?.value).toBe(true);
    expect(facts.last_radiation_date?.value).toBe('2025-03-01');
    expect(imp.timeline.metastaticLines).toBe(1);
    expect(facts.prior_therapy_classes?.value).toEqual(['EGFR_TKI']);
    // Ongoing therapy: the last dose is today.
    expect(facts.last_systemic_therapy_date?.value).toBe(NOW);
  });

  it('Mei: HER2-positive, ER-positive, LVEF from the echo', () => {
    const { facts } = factsOf('mei');
    expect(facts.her2_status).toEqual({ value: 'POSITIVE', qualifier: 'IHC 3+' });
    expect(facts.er_status?.value).toBe('POSITIVE');
    expect(facts.lvef_percent).toEqual({ value: 58, observedAt: '2026-06-01' });
    expect(facts.brain_mets_status?.value).toBe('TREATED_STABLE');
    expect(facts.prior_lines_metastatic?.value).toBe(1);
  });

  it('intake answers are catalog facts with a quote, waiting for confirmation', () => {
    for (const s of SAMPLE_PATIENTS) {
      const store = forge({}, s.intake, AT);
      expect(Object.keys(store).length).toBe(s.intake.length);
      for (const f of Object.values(store)) {
        expect(f.status).toBe('EXTRACTED');
        expect(f.source.document).toBe('INTAKE');
        expect(f.source.quote).not.toBe('');
      }
    }
  });

  it('every sample yields only catalog facts with a source quote', () => {
    for (const s of SAMPLE_PATIENTS) {
      const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), NOW);
      for (const c of imp.candidates) expect(c.source.quote ?? '').not.toBe('');
    }
  });
});

describe('FHIR input handling', () => {
  it('rejects non-JSON and non-FHIR input with codes', () => {
    expect(() => parseFhirText('hello')).toThrow(FhirInputError);
    expect(() => parseFhirText('{"a":1}')).toThrow(FhirInputError);
    expect(() => parseFhirText('{"resourceType":"Bundle","entry":[]}')).toThrow(FhirInputError);
  });

  it('accepts NDJSON', () => {
    const r = parseFhirText(
      '{"resourceType":"Patient","gender":"male","birthDate":"1960-01-01"}\n{"resourceType":"Observation","status":"final","code":{"text":"Platelets"},"valueQuantity":{"value":150000,"unit":"/uL"},"effectiveDateTime":"2026-11-01"}',
    );
    const imp = mapFhir(r, NOW);
    expect(imp.candidates.find((c) => c.id === 'platelets')?.value).toBe(150);
    expect(imp.candidates.find((c) => c.id === 'age_years')?.value).toBe(66);
  });
});

describe('drug lookup', () => {
  it('prefers the longest name, aliases and RxCUI', () => {
    expect(findDrug('Enhertu 5.4 mg/kg')?.classes[0]).toBe('ADC_TOPO1');
    expect(findDrug('trastuzumab deruxtecan')?.name).toBe('trastuzumab deruxtecan');
    expect(findDrug('Trastuzumab 6 mg/kg')?.name).toBe('trastuzumab');
    expect(findDrug('x', '1721560')?.name).toBe('osimertinib');
    expect(findDrug('vitamin D')).toBeUndefined();
    expect(searchDrugs('tro').map((d) => d.name)).toContain('sacituzumab govitecan');
  });
});

describe('treatment line reconstructor', () => {
  const carbo = findDrug('carboplatin');
  const gem = findDrug('gemcitabine');
  const eri = findDrug('eribulin');
  if (!carbo || !gem || !eri) throw new Error('drugs');
  const courses = [
    { drug: carbo, label: 'carbo', start: '2025-03-03', end: '2025-09-15' },
    { drug: gem, label: 'gem', start: '2025-03-10', end: '2025-09-15' },
    { drug: eri, label: 'eribulin', start: '2025-10-06', end: '2026-10-02' },
  ];

  it('groups drugs started together and counts metastatic lines', () => {
    const t = reconstruct(courses, '2025-02-10');
    expect(t.regimens).toHaveLength(2);
    expect(t.metastaticLines).toBe(2);
  });

  it('is uncertain without a metastatic date, until the patient sets the setting', () => {
    let t = reconstruct(courses);
    expect(t.metastaticLines).toBeNull();
    t = setSetting(setSetting(t, 0, 'METASTATIC'), 1, 'METASTATIC');
    expect(t.metastaticLines).toBe(2);
  });

  it('merges and splits', () => {
    const t = reconstruct(courses, '2025-01-01');
    expect(mergeWithNext(t, 0).metastaticLines).toBe(1);
    expect(splitCourse(t, 0, 1).metastaticLines).toBe(3);
  });
});

describe('Pathology Lens brain rules', () => {
  const doc = (text: string) => readNote({ text, document: 'IMAGING_REPORT' });
  it('does not read bone lesions as brain disease', () => {
    expect(
      doc('New sclerotic bone lesions.').find((c) => c.id === 'brain_mets_status'),
    ).toBeUndefined();
  });
  it('reads RECIST measurable disease, and never non-measurable as measurable', () => {
    const m = (text: string) => doc(text).find((c) => c.id === 'measurable_disease')?.value;
    expect(m('Impression: measurable disease per RECIST 1.1.')).toBe(true);
    expect(m('Bone-only, non-measurable disease.')).toBe(false);
    expect(m('No measurable disease.')).toBe(false);
  });
  it('reads new brain metastases as active', () => {
    expect(doc('Two new brain metastases in the left parietal lobe.')[0]?.value).toBe('ACTIVE');
  });
});
