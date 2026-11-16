// The glossary's term patterns and expected matches, shared with the Android and iOS ports
// (packages/conformance/records/glossary.json). The web module is the source of truth; this test
// fails when the shared file drifts. Regenerate with:
//   UPDATE_FIXTURES=1 pnpm --filter @inclusion/web exec vitest run src/application/glossary/nativeGlossary.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GLOSSARY_PATTERNS, GLOSSARY_TERMS, glossarySegments } from './glossary';

const FILE = join(import.meta.dirname, '../../../../../packages/conformance/records/glossary.json');

/** Texts every port must split exactly like the web. */
const EXAMPLES = [
  'ECOG performance status 0-1 and measurable disease per RECIST 1.1.',
  'HER2-low (IHC 1+, or IHC 2+ with negative ISH) metastatic breast cancer',
  'No prior antibody-drug conjugate; no ADC within 28 days (washout).',
  'EGFR exon 19 deletion or L858R; eGFR ≥ 30 mL/min; AST and ALT ≤ 2.5 × ULN',
  'Known active brain metastases or CNS disease; prior PD-1 or PD-L1 immunotherapy',
  'HR+/HER2- disease after a CDK4/6 inhibitor and endocrine therapy',
  'Randomized, placebo-controlled; neoadjuvant or adjuvant chemotherapy allowed',
  'Histologically confirmed NSCLC with KRAS G12C mutation on ctDNA or tissue biopsy',
  'ANC ≥ 1.5 × 10^9/L, platelets ≥ 100 × 10^9/L, hemoglobin ≥ 9 g/dL; QTcF ≤ 470 ms; LVEF ≥ 50%',
];

function content(): string {
  return `${JSON.stringify(
    {
      terms: GLOSSARY_TERMS.map((id) => ({
        id,
        patterns: GLOSSARY_PATTERNS[id].map((re) => ({
          source: re.source,
          ignoreCase: re.flags.includes('i'),
        })),
      })),
      examples: EXAMPLES.map((text) => ({ text, segments: glossarySegments(text) })),
    },
    null,
    2,
  )}\n`;
}

describe('native glossary fixture', () => {
  it('packages/conformance/records/glossary.json matches the web glossary', () => {
    const c = content();
    if (process.env.UPDATE_FIXTURES === '1') writeFileSync(FILE, c);
    expect(existsSync(FILE), 'glossary.json is missing: run with UPDATE_FIXTURES=1').toBe(true);
    expect(readFileSync(FILE, 'utf8')).toBe(c);
  });
});
