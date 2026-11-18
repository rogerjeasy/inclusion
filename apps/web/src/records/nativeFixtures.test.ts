// Shared records fixtures for the Android and iOS ports (OPS-04). The web records code is the source
// of truth: this test builds the fixtures from it and fails when the files in
// packages/conformance/records drift. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/records/nativeFixtures.test.ts
// The Kotlin and Swift mappers run the same patients and notes and must produce the same candidates.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { factsSignature } from '../application/patient/demoPack';
import { DRUGS } from './drugs';
import { confirmAll, engineFacts, forge } from './facts';
import { mapFhir, parseFhirText } from './fhir';
import { readNote, type NoteDoc } from './notes/patterns';
import { SAMPLE_PATIENTS } from './samples';
import { ZIP_CENTROIDS } from './geo/zipCentroids.data';

const DIR = join(import.meta.dirname, '../../../../packages/conformance/records');
/** The fixed "today" the expected candidates are computed for (age depends on it). */
const NOW = '2026-11-15';

/** Notes that pin the Pathology Lens rules beyond what the sample patients contain. */
const NOTES: readonly NoteDoc[] = [
  { document: 'PATHOLOGY_REPORT', text: 'HER2 (IHC): 1+ (low). ER: negative (<1%). PR: negative.' },
  { document: 'PATHOLOGY_REPORT', text: 'HER2 IHC 2+, ISH not amplified (ratio 1.4).' },
  { document: 'PATHOLOGY_REPORT', text: 'HER2 IHC 3+. Estrogen receptor positive, 95% of cells.' },
  { document: 'PATHOLOGY_REPORT', text: 'HER2 IHC 0. ER positive (80%), PR positive (40%).' },
  { document: 'PATHOLOGY_REPORT', text: 'PD-L1 (22C3) tumor proportion score: 60%.' },
  { document: 'PATHOLOGY_REPORT', text: 'PD-L1 TPS <1%.' },
  // The rule errors the first E2 run found (eval/RESULTS.md); every platform must read them alike.
  { document: 'PATHOLOGY_REPORT', text: 'ER <1%; PR <1%; HER2 1+.' },
  { document: 'PATHOLOGY_REPORT', text: 'ER-low positive (8%), PR negative.' },
  { document: 'PATHOLOGY_REPORT', text: 'PD-L1 high, TPS >=50%.' },
  {
    document: 'PATHOLOGY_REPORT',
    text: 'HER2 (4B5) IHC score 2+ (equivocal). Reflex FISH: HER2/CEP17 ratio 1.3, average HER2 copy number 3.1 signals/cell; not amplified.',
  },
  {
    document: 'CLINICAL_NOTE',
    text: 'ER 85%, PR 10%, HER2 IHC 2+ with FISH ratio 1.1 (not amplified). ECOG 1.',
  },
  {
    document: 'IMAGING_REPORT',
    text: 'Restaging CT shows PR, with a 40% decrease in target lesions.',
  },
  { document: 'CLINICAL_NOTE', text: 'Presented to the ER with dyspnea; SpO2 88% on room air.' },
  {
    document: 'PATHOLOGY_REPORT',
    text: 'EGFR exon 19 deletion detected. ALK rearrangement not detected.',
  },
  { document: 'PATHOLOGY_REPORT', text: 'EGFR L858R mutation detected. KRAS G12C not detected.' },
  { document: 'PATHOLOGY_REPORT', text: 'Invasive ductal carcinoma, grade 3.' },
  { document: 'PATHOLOGY_REPORT', text: 'Lung adenocarcinoma. Pathologic stage IVB.' },
  { document: 'IMAGING_REPORT', text: 'New sclerotic bone lesions.' },
  { document: 'IMAGING_REPORT', text: 'Impression: measurable disease per RECIST 1.1.' },
  { document: 'IMAGING_REPORT', text: 'Bone-only, non-measurable disease.' },
  { document: 'IMAGING_REPORT', text: 'No measurable disease.' },
  { document: 'IMAGING_REPORT', text: 'Two new brain metastases in the left parietal lobe.' },
  {
    document: 'IMAGING_REPORT',
    text: 'Impression: Two treated metastases, stable. No new intracranial lesions.',
  },
  { document: 'IMAGING_REPORT', text: 'No evidence of intracranial metastatic disease.' },
  { document: 'CLINICAL_NOTE', text: 'ECOG performance status 1. LVEF 58% on echo.' },
  { document: 'CLINICAL_NOTE', text: 'Germline testing: BRCA2 pathogenic variant.' },
];

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

function fixtures(): Record<string, string> {
  const files: Record<string, string> = {};
  for (const s of SAMPLE_PATIENTS) {
    files[`patients/${s.id}.json`] = json({
      id: s.id,
      name: s.name,
      zip: s.zip,
      radiusKm: s.radiusKm,
      intake: s.intake,
      bundle: s.bundle,
    });
    const imp = mapFhir(parseFhirText(JSON.stringify(s.bundle)), NOW);
    files[`expected/${s.id}.json`] = json({
      now: NOW,
      candidates: imp.candidates,
      timeline: imp.timeline,
      notes: imp.notes.length,
      // The demo pack's key: the confirmed facts after "Confirm all" (records + intake).
      signature: factsSignature(
        engineFacts(confirmAll(forge({}, [...imp.candidates, ...s.intake], NOW), NOW)),
      ),
    });
  }
  files['notes.json'] = json(NOTES.map((n) => ({ note: n, candidates: readNote(n) })));
  files['drugs.json'] = json(DRUGS);
  files['zip-centroids.txt'] = ZIP_CENTROIDS;
  return files;
}

describe('native records fixtures', () => {
  const update = process.env.UPDATE_FIXTURES === '1';
  for (const [path, content] of Object.entries(fixtures())) {
    it(`${path} matches the web records code`, () => {
      const file = join(DIR, path);
      if (update) {
        mkdirSync(join(file, '..'), { recursive: true });
        writeFileSync(file, content);
      }
      expect(existsSync(file), `${path} is missing: run with UPDATE_FIXTURES=1`).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(content);
    });
  }
});
