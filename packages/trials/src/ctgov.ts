// ClinicalTrials.gov API v2 (https://clinicaltrials.gov/data-api/api): the subset of a study record
// Inclusion reads, and the query that selects the version 1 scope (architecture §7.1).
// Every field is optional because registry records are third-party input; projectStudy() decides
// what is usable.

export interface CtgDateStruct {
  readonly date?: string;
}

export interface CtgContact {
  readonly name?: string;
  readonly role?: string;
  readonly phone?: string;
  readonly phoneExt?: string;
  readonly email?: string;
}

export interface CtgLocation {
  readonly facility?: string;
  readonly status?: string;
  readonly city?: string;
  readonly state?: string;
  readonly zip?: string;
  readonly country?: string;
  readonly contacts?: readonly CtgContact[];
  readonly geoPoint?: { readonly lat?: number; readonly lon?: number };
}

export interface CtgArmGroup {
  readonly label?: string;
  readonly type?: string;
  readonly description?: string;
  readonly interventionNames?: readonly string[];
}

export interface CtgIntervention {
  readonly type?: string;
  readonly name?: string;
  readonly description?: string;
}

export interface CtgStudy {
  readonly protocolSection?: {
    readonly identificationModule?: {
      readonly nctId?: string;
      readonly briefTitle?: string;
      readonly officialTitle?: string;
    };
    readonly statusModule?: {
      readonly overallStatus?: string;
      readonly startDateStruct?: CtgDateStruct;
      readonly lastUpdatePostDateStruct?: CtgDateStruct;
    };
    readonly conditionsModule?: {
      readonly conditions?: readonly string[];
      readonly keywords?: readonly string[];
    };
    readonly designModule?: {
      readonly studyType?: string;
      readonly phases?: readonly string[];
      readonly designInfo?: {
        readonly allocation?: string;
        readonly interventionModel?: string;
        readonly primaryPurpose?: string;
        readonly maskingInfo?: { readonly masking?: string };
      };
      readonly enrollmentInfo?: { readonly count?: number };
    };
    readonly armsInterventionsModule?: {
      readonly armGroups?: readonly CtgArmGroup[];
      readonly interventions?: readonly CtgIntervention[];
    };
    readonly eligibilityModule?: {
      readonly eligibilityCriteria?: string;
      readonly healthyVolunteers?: boolean;
      readonly sex?: string;
      readonly minimumAge?: string;
      readonly maximumAge?: string;
      readonly stdAges?: readonly string[];
    };
    readonly contactsLocationsModule?: {
      readonly centralContacts?: readonly CtgContact[];
      readonly locations?: readonly CtgLocation[];
    };
    readonly descriptionModule?: {
      readonly briefSummary?: string;
      readonly detailedDescription?: string;
    };
  };
  readonly derivedSection?: {
    readonly conditionBrowseModule?: {
      readonly meshes?: readonly { readonly id?: string; readonly term?: string }[];
    };
  };
}

export interface CtgPage {
  readonly studies: readonly CtgStudy[];
  readonly nextPageToken?: string;
  readonly totalCount?: number;
}

export const CTGOV_STUDIES_URL = 'https://clinicaltrials.gov/api/v2/studies';

/** The cancers in version 1, in facts-onc-1 `primary_cancer` terms. */
export const CANCERS = ['BREAST', 'NSCLC'] as const;
export type Cancer = (typeof CANCERS)[number];

/** The registry condition searched for each cancer. API v2 expands these through MeSH synonyms. */
export const CANCER_QUERIES: Readonly<Record<Cancer, string>> = {
  BREAST: 'breast cancer',
  NSCLC: 'non-small cell lung cancer',
};

/** Only the modules the compiler, the gates and the bundle need (architecture §7.1). */
export const CTGOV_FIELDS = [
  'protocolSection.identificationModule',
  'protocolSection.statusModule',
  'protocolSection.conditionsModule',
  'protocolSection.designModule',
  'protocolSection.armsInterventionsModule',
  'protocolSection.eligibilityModule',
  'protocolSection.contactsLocationsModule',
  'protocolSection.descriptionModule',
  'derivedSection.conditionBrowseModule',
] as const;

export const CTGOV_PAGE_SIZE = 200;

/**
 * One page of recruiting, interventional studies with a US location that enrol adults, for one
 * cancer. projectStudy() and classifyScope() re-check every one of these conditions on the record,
 * so the query only narrows the download.
 */
export function studiesUrl(cancer: Cancer, pageToken?: string): string {
  const params = new URLSearchParams({
    format: 'json',
    'query.cond': CANCER_QUERIES[cancer],
    'filter.overallStatus': 'RECRUITING',
    'filter.advanced':
      'AREA[StudyType]INTERVENTIONAL AND AREA[LocationCountry]"United States" AND (AREA[StdAge]ADULT OR AREA[StdAge]OLDER_ADULT)',
    fields: CTGOV_FIELDS.join(','),
    pageSize: String(CTGOV_PAGE_SIZE),
  });
  if (pageToken === undefined) params.set('countTotal', 'true');
  else params.set('pageToken', pageToken);
  return `${CTGOV_STUDIES_URL}?${params.toString()}`;
}

/** Narrows an untrusted JSON reply to a page; throws when it is not one. */
export function parsePage(json: unknown): CtgPage {
  if (typeof json !== 'object' || json === null) throw new Error('CTGOV_BAD_PAGE');
  const o = json as Record<string, unknown>;
  if (!Array.isArray(o.studies)) throw new Error('CTGOV_BAD_PAGE');
  const studies = o.studies.filter(
    (s): s is CtgStudy => typeof s === 'object' && s !== null && !Array.isArray(s),
  );
  const page: { studies: CtgStudy[]; nextPageToken?: string; totalCount?: number } = { studies };
  if (typeof o.nextPageToken === 'string' && o.nextPageToken !== '') {
    page.nextPageToken = o.nextPageToken;
  }
  if (typeof o.totalCount === 'number') page.totalCount = o.totalCount;
  return page;
}
