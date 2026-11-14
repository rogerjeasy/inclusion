import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  cancersOf,
  canonicalJson,
  classifyScope,
  isVerbatimSpan,
  normalizeText,
  parsePage,
  projectStudy,
  recordHash,
  registryText,
  sourceHash,
  studiesUrl,
  unescapeMarkdown,
  type RegistryStudy,
} from '../src/index.ts';

const page = parsePage(
  JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/ctgov-page.json'), 'utf8')),
);
const [breastRaw, , , brokenRaw] = page.studies;

function project(i: number): RegistryStudy {
  const s = projectStudy(page.studies[i] ?? {});
  if (s === undefined) throw new Error(`fixture ${i} did not project`);
  return s;
}

describe('studiesUrl', () => {
  it('asks for recruiting, interventional, adult, US studies with only the kept modules', () => {
    const url = new URL(studiesUrl('BREAST'));
    expect(url.origin + url.pathname).toBe('https://clinicaltrials.gov/api/v2/studies');
    expect(url.searchParams.get('query.cond')).toBe('breast cancer');
    expect(url.searchParams.get('filter.overallStatus')).toBe('RECRUITING');
    expect(url.searchParams.get('filter.advanced')).toContain('AREA[StudyType]INTERVENTIONAL');
    expect(url.searchParams.get('filter.advanced')).toContain('"United States"');
    expect(url.searchParams.get('fields')).toContain('protocolSection.eligibilityModule');
    expect(url.searchParams.get('countTotal')).toBe('true');
    expect(url.searchParams.has('pageToken')).toBe(false);
  });

  it('passes the page token on later pages', () => {
    const url = new URL(studiesUrl('NSCLC', 'abc'));
    expect(url.searchParams.get('query.cond')).toBe('non-small cell lung cancer');
    expect(url.searchParams.get('pageToken')).toBe('abc');
    expect(url.searchParams.has('countTotal')).toBe(false);
  });
});

describe('parsePage', () => {
  it('reads studies, the next token and the total', () => {
    expect(page.studies).toHaveLength(4);
    expect(page.nextPageToken).toBe('page-2');
    expect(page.totalCount).toBe(4);
  });

  it('rejects a reply that is not a page', () => {
    expect(() => parsePage(null)).toThrow('CTGOV_BAD_PAGE');
    expect(() => parsePage({ studies: 'x' })).toThrow('CTGOV_BAD_PAGE');
  });

  it('treats an empty next token as the last page', () => {
    expect(parsePage({ studies: [], nextPageToken: '' }).nextPageToken).toBeUndefined();
  });
});

describe('projectStudy', () => {
  it('keeps the fields the compiler and bundle need', () => {
    const s = project(0);
    expect(s.nctId).toBe('NCT99100001');
    expect(s.phases).toEqual(['PHASE3']);
    expect(s.startDate).toBe('2026-05');
    expect(s.lastUpdated).toBe('2026-10-01');
    expect(s.design).toEqual({
      allocation: 'RANDOMIZED',
      interventionModel: 'PARALLEL',
      primaryPurpose: 'TREATMENT',
      masking: 'NONE',
      enrollment: 540,
    });
    expect(s.arms[0]).toEqual({
      label: 'Arm A: ADC',
      type: 'EXPERIMENTAL',
      description: 'Synthetic ADC every 3 weeks until progression.',
      interventions: ['Drug: SYN-101'],
    });
    expect(s.eligibility.minimumAge).toBe('18 Years');
    expect(s.eligibility).not.toHaveProperty('maximumAge');
    expect(s.meshTerms).toEqual(['Breast Neoplasms']);
  });

  it('keeps only US sites with coordinates, and falls back to the study status and central contact', () => {
    const s = project(0);
    expect(s.sites.map((x) => x.city)).toEqual(['Columbus', 'Cleveland']);
    expect(s.sites[0]?.contact).toEqual({ name: 'Site Coordinator', phone: '555-0101 ext. 12' });
    expect(s.sites[1]?.status).toBe('RECRUITING');
    expect(s.sites[1]?.contact).toEqual({
      name: 'Central Desk',
      phone: '555-0100',
      email: 'central@example.org',
    });
  });

  it('never stores undefined values (Firestore rejects them)', () => {
    const walk = (v: unknown): void => {
      expect(v).not.toBeUndefined();
      if (v !== null && typeof v === 'object') Object.values(v).forEach(walk);
    };
    for (let i = 0; i < 3; i++) walk(project(i));
  });

  it('rejects records without a valid NCT ID, title or criteria', () => {
    expect(projectStudy(brokenRaw ?? {})).toBeUndefined();
    expect(projectStudy({})).toBeUndefined();
    const noCriteria = structuredClone(breastRaw);
    delete (noCriteria as { protocolSection: { eligibilityModule?: unknown } }).protocolSection
      .eligibilityModule;
    expect(projectStudy(noCriteria ?? {})).toBeUndefined();
  });
});

describe('scope', () => {
  it('accepts breast and NSCLC studies with an open US site', () => {
    expect(classifyScope(project(0))).toEqual({ inScope: true, cancers: ['BREAST'] });
    expect(classifyScope(project(1))).toEqual({ inScope: true, cancers: ['NSCLC'] });
  });

  it('rejects small-cell lung cancer alone', () => {
    expect(classifyScope(project(2))).toEqual({ inScope: false, reasons: ['NO_CANCER_MATCH'] });
  });

  it('names every reason a study is out of scope', () => {
    const s: RegistryStudy = {
      ...project(0),
      overallStatus: 'COMPLETED',
      studyType: 'OBSERVATIONAL',
      eligibility: { ...project(0).eligibility, stdAges: ['CHILD'] },
      sites: project(0).sites.map((x) => ({ ...x, status: 'COMPLETED' as const })),
    };
    expect(classifyScope(s)).toEqual({
      inScope: false,
      reasons: ['NOT_RECRUITING', 'NOT_INTERVENTIONAL', 'NOT_ADULT', 'NO_US_SITE'],
    });
  });

  it.each([
    [['Lung Cancer'], ['NSCLC']],
    [['Lung Adenocarcinoma'], ['NSCLC']],
    [['NSCLC', 'Small Cell Lung Cancer'], ['NSCLC']],
    [['Extensive-stage SCLC'], []],
    [
      ['Triple Negative Breast Cancer', 'Non Small Cell Lung Cancer'],
      ['BREAST', 'NSCLC'],
    ],
    [['TNBC'], ['BREAST']],
    [['Breast Feeding'], []],
    [['Healthy'], []],
  ])('matches %j as %j', (conditions, expected) => {
    expect(cancersOf({ conditions, keywords: [], meshTerms: [], title: 'x' })).toEqual(expected);
  });
});

describe('registry text', () => {
  it('decodes Markdown escapes so spans copy cleanly', () => {
    expect(unescapeMarkdown('Age \\>= 18 \\* note')).toBe('Age >= 18 * note');
    expect(unescapeMarkdown('10\\^9/L \\[ULN\\] A \\& B')).toBe('10^9/L [ULN] A & B');
    expect(unescapeMarkdown('C:\\path\\n')).toBe('C:\\path\\n');
  });

  it('includes criteria, structured age and sex, design, arms and description', () => {
    const t = registryText(project(0));
    expect(t).toContain('ELIGIBILITY CRITERIA\nInclusion Criteria:');
    expect(t).toContain('* Age >= 18 years');
    expect(t).toContain('Minimum age: 18 Years\nMaximum age: none stated\nSex: ALL');
    expect(t).toContain('Allocation: RANDOMIZED');
    expect(t).toContain('Arm: Arm A: ADC (EXPERIMENTAL)');
    expect(t).toContain('Intervention: SYN-101 (DRUG)\nIV infusion every 3 weeks');
    expect(t).toContain('BRIEF SUMMARY\nThis synthetic study');
    expect(t).not.toContain('DETAILED DESCRIPTION');
  });

  it('normalizes only Unicode and whitespace', () => {
    expect(normalizeText('  LVEF ≥ 50%\n\tby echo ')).toBe('LVEF ≥ 50% by echo');
    expect(normalizeText('é')).toBe('é');
    expect(normalizeText('Age >= 18')).not.toBe(normalizeText('age >= 18'));
  });

  it('accepts verbatim spans across line breaks and rejects paraphrases', () => {
    const n = normalizeText(registryText(project(0)));
    expect(isVerbatimSpan('Age >= 18 years', n)).toBe(true);
    expect(isVerbatimSpan('Inclusion Criteria:  * Age >=\n18 years', n)).toBe(true);
    expect(isVerbatimSpan('Age at least 18 years', n)).toBe(false);
    expect(isVerbatimSpan('   ', n)).toBe(false);
  });
});

describe('hashes', () => {
  it('sorts keys at every level', () => {
    expect(canonicalJson({ b: 1, a: { d: [2, { y: 1, x: 0 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[2,{"x":0,"y":1}]},"b":1}',
    );
  });

  it('ignores sites and status in sourceHash but not in recordHash', async () => {
    const a = project(0);
    const b: RegistryStudy = { ...a, overallStatus: 'ACTIVE_NOT_RECRUITING', sites: [] };
    expect(await sourceHash(a)).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(await sourceHash(b)).toBe(await sourceHash(a));
    expect(await recordHash(b)).not.toBe(await recordHash(a));
  });

  it('changes sourceHash when the criteria change', async () => {
    const a = project(0);
    const b: RegistryStudy = { ...a, eligibility: { ...a.eligibility, criteria: 'changed' } };
    expect(await sourceHash(b)).not.toBe(await sourceHash(a));
  });

  it('is stable for the same content', async () => {
    expect(await sourceHash(project(1))).toBe(await sourceHash(project(1)));
  });
});
