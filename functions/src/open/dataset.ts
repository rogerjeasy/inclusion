// OpenCriteria (ECO-01): the compiled, validated eligibility rules of every trial in the bundle,
// published as an open dataset next to each bundle and served read-only by the openCriteria API.
// Public trial data only. Site contacts (names, phones, emails) are left out on purpose: the
// dataset is about criteria, and the registry stays the source for who to call.
import type { CriteriaProgram1 } from '@inclusion/trials';

export const OPEN_PREFIX = 'open';
export const openDatasetFile = (version: number) => `${OPEN_PREFIX}/opencriteria-v${version}.json`;
export const OPEN_LATEST_FILE = `${OPEN_PREFIX}/latest.json`;

export const OPEN_LICENSE = {
  id: 'CC-BY-4.0',
  url: 'https://creativecommons.org/licenses/by/4.0/',
  appliesTo:
    'The compiled rules, questions, plain summaries and burden items (the work Inclusion adds). The registry text quoted in each "span" comes from ClinicalTrials.gov.',
  attributionRequired:
    'Inclusion OpenCriteria (https://inclusion-2fd28-app.web.app/open/latest.json)',
} as const;

export const OPEN_SOURCE = {
  name: 'ClinicalTrials.gov',
  url: 'https://clinicaltrials.gov/',
  terms: 'https://clinicaltrials.gov/about-site/terms-conditions',
  attribution:
    'Trial records and eligibility text from ClinicalTrials.gov, a service of the U.S. National Library of Medicine (NLM). Records are retrieved nightly and may have changed since; check the registry for the current version. NLM does not endorse Inclusion or this dataset, and it is not an official ClinicalTrials.gov product.',
} as const;

export const OPEN_DISCLAIMER =
  'Machine-compiled from public registry text and published only after deterministic validation gates; review.status says whether a person reviewed it. Not medical advice: only a study team can say whether someone can join a study.';

/** One trial in the dataset: identity, provenance, and the rules with their verbatim spans. */
export interface OpenTrial {
  readonly nctId: string;
  readonly title: string;
  readonly registryUrl: string;
  readonly lastUpdated?: string;
  readonly phase: CriteriaProgram1['phase'];
  readonly scope: CriteriaProgram1['scope'];
  readonly compilerVersion: string;
  readonly sourceHash: string;
  readonly review: CriteriaProgram1['review'];
  readonly plainSummary: string;
  readonly hard: CriteriaProgram1['hard'];
  readonly soft: CriteriaProgram1['soft'];
  readonly burden: CriteriaProgram1['burden'];
}

export interface OpenDataset {
  readonly dataset: 'OpenCriteria';
  readonly version: number;
  readonly generatedAt: string;
  readonly scope: string;
  readonly schemas: { readonly program: string; readonly facts: string; readonly url: string };
  readonly license: typeof OPEN_LICENSE;
  readonly source: typeof OPEN_SOURCE;
  readonly disclaimer: string;
  readonly count: number;
  readonly trials: readonly OpenTrial[];
}

export function openTrial(p: CriteriaProgram1): OpenTrial {
  return {
    nctId: p.nctId,
    title: p.title,
    registryUrl: `https://clinicaltrials.gov/study/${p.nctId}`,
    ...(p.lastUpdated === undefined ? {} : { lastUpdated: p.lastUpdated }),
    phase: p.phase,
    scope: p.scope,
    compilerVersion: p.compilerVersion,
    sourceHash: p.sourceHash,
    review: p.review,
    plainSummary: p.plainSummary,
    hard: p.hard,
    soft: p.soft,
    burden: p.burden,
  };
}

export function openDataset(
  version: number,
  scope: string,
  programs: readonly CriteriaProgram1[],
  now: Date,
): OpenDataset {
  const trials = [...programs].sort((a, b) => a.nctId.localeCompare(b.nctId)).map(openTrial);
  return {
    dataset: 'OpenCriteria',
    version,
    generatedAt: now.toISOString(),
    scope,
    schemas: {
      program: 'criteria-program-1',
      facts: 'facts-onc-1',
      url: 'https://github.com/rogerjeasy/inclusion/tree/main/packages/schema/schemas',
    },
    license: OPEN_LICENSE,
    source: OPEN_SOURCE,
    disclaimer: OPEN_DISCLAIMER,
    count: trials.length,
    trials,
  };
}

/** The pointer clients and the API read first. */
export interface OpenLatest {
  readonly dataset: 'OpenCriteria';
  readonly version: number;
  readonly path: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly count: number;
  readonly generatedAt: string;
  readonly license: string;
}
