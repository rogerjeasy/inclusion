// The registry record Inclusion keeps for one study (`registry/{nctId}`, architecture §8.3): a
// projection of the API v2 record onto what the compiler, the gates and the bundle read.
import type { Site } from '@inclusion/schema/generated/ts/criteria-program-1.d.ts';
import { CANCERS, type Cancer, type CtgContact, type CtgLocation, type CtgStudy } from './ctgov.ts';

export type { Site };

export const PHASES = ['EARLY_PHASE1', 'PHASE1', 'PHASE2', 'PHASE3', 'PHASE4', 'NA'] as const;
export type Phase = (typeof PHASES)[number];

export const SITE_STATUSES = [
  'RECRUITING',
  'NOT_YET_RECRUITING',
  'ACTIVE_NOT_RECRUITING',
  'ENROLLING_BY_INVITATION',
  'COMPLETED',
  'SUSPENDED',
  'TERMINATED',
  'WITHDRAWN',
] as const satisfies readonly Site['status'][];

export type Sex = 'ALL' | 'FEMALE' | 'MALE';

export interface RegistryArm {
  readonly label: string;
  readonly type?: string;
  readonly description?: string;
  readonly interventions: readonly string[];
}

export interface RegistryIntervention {
  readonly type?: string;
  readonly name: string;
  readonly description?: string;
}

export interface RegistryStudy {
  readonly nctId: string;
  readonly title: string;
  readonly officialTitle?: string;
  readonly overallStatus: string;
  readonly startDate?: string;
  readonly lastUpdated?: string;
  readonly conditions: readonly string[];
  readonly keywords: readonly string[];
  readonly meshTerms: readonly string[];
  readonly studyType: string;
  readonly phases: readonly Phase[];
  readonly design: {
    readonly allocation?: string;
    readonly interventionModel?: string;
    readonly primaryPurpose?: string;
    readonly masking?: string;
    readonly enrollment?: number;
  };
  readonly arms: readonly RegistryArm[];
  readonly interventions: readonly RegistryIntervention[];
  readonly eligibility: {
    readonly criteria: string;
    readonly sex: Sex;
    readonly minimumAge?: string;
    readonly maximumAge?: string;
    readonly stdAges: readonly string[];
    readonly healthyVolunteers?: boolean;
  };
  readonly description: {
    readonly brief?: string;
    readonly detailed?: string;
  };
  /** US sites with coordinates, in the criteria-program-1 site shape. */
  readonly sites: readonly Site[];
}

const NCT_ID = /^NCT[0-9]{8}$/;
const DATE = /^[0-9]{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?$/;
const US = 'United States';
const MAX_SITES = 2000;

/** Copies only the defined, non-empty values, so optional keys are absent rather than undefined. */
function defined<T extends Record<string, unknown>>(
  o: T,
): { [K in keyof T]?: Exclude<T[K], undefined> } {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    out[k] = v;
  }
  return out as { [K in keyof T]?: Exclude<T[K], undefined> };
}

function text(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t === '' ? undefined : t.slice(0, max);
}

function strings(v: readonly unknown[] | undefined, max = 300): string[] {
  return (v ?? []).map((s) => text(s, max)).filter((s): s is string => s !== undefined);
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[]): T | undefined {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

function contactOf(c: CtgContact | undefined): Site['contact'] | undefined {
  if (c === undefined) return undefined;
  const phone = text(c.phone, 30);
  const contact = defined({
    name: text(c.name, 200),
    phone:
      phone === undefined
        ? undefined
        : `${phone}${c.phoneExt ? ` ext. ${c.phoneExt}` : ''}`.slice(0, 40),
    email: text(c.email, 200),
  });
  return Object.keys(contact).length === 0 ? undefined : contact;
}

function siteOf(
  loc: CtgLocation,
  overallStatus: string,
  central: Site['contact'] | undefined,
): Site | undefined {
  if (loc.country !== US) return undefined;
  const lat = loc.geoPoint?.lat;
  const lon = loc.geoPoint?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') return undefined;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return undefined;
  }
  const facility = text(loc.facility, 300);
  const city = text(loc.city, 120);
  // A site without a status of its own follows the study's overall status.
  const status = oneOf(loc.status ?? overallStatus, SITE_STATUSES);
  if (facility === undefined || city === undefined || status === undefined) return undefined;
  const contact = contactOf(loc.contacts?.[0]) ?? central;
  return {
    facility,
    city,
    ...defined({ state: text(loc.state, 120), zip: text(loc.zip, 16) }),
    country: US,
    lat,
    lon,
    status,
    ...(contact === undefined ? {} : { contact }),
  };
}

/**
 * Projects an API v2 record onto a RegistryStudy, or returns undefined when the record lacks what
 * every later step needs (an NCT ID, a title, eligibility text).
 */
export function projectStudy(study: CtgStudy): RegistryStudy | undefined {
  const p = study.protocolSection;
  const nctId = p?.identificationModule?.nctId;
  if (nctId === undefined || !NCT_ID.test(nctId)) return undefined;
  const title = text(p?.identificationModule?.briefTitle, 300);
  const criteria = text(p?.eligibilityModule?.eligibilityCriteria, 100_000);
  if (title === undefined || criteria === undefined) return undefined;

  const overallStatus = text(p?.statusModule?.overallStatus, 40) ?? 'UNKNOWN';
  const startDate = p?.statusModule?.startDateStruct?.date;
  const lastUpdated = p?.statusModule?.lastUpdatePostDateStruct?.date;
  const elig = p?.eligibilityModule;
  const design = p?.designModule;
  const central = contactOf(p?.contactsLocationsModule?.centralContacts?.[0]);

  const sites: Site[] = [];
  for (const loc of p?.contactsLocationsModule?.locations ?? []) {
    const site = siteOf(loc, overallStatus, central);
    if (site !== undefined) sites.push(site);
    if (sites.length === MAX_SITES) break;
  }

  return {
    nctId,
    title,
    ...defined({ officialTitle: text(p?.identificationModule?.officialTitle, 600) }),
    overallStatus,
    ...defined({
      startDate: startDate !== undefined && DATE.test(startDate) ? startDate : undefined,
      lastUpdated:
        lastUpdated !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(lastUpdated)
          ? lastUpdated
          : undefined,
    }),
    conditions: strings(p?.conditionsModule?.conditions),
    keywords: strings(p?.conditionsModule?.keywords),
    meshTerms: strings(study.derivedSection?.conditionBrowseModule?.meshes?.map((m) => m.term)),
    studyType: text(design?.studyType, 40) ?? 'UNKNOWN',
    phases: [...new Set((design?.phases ?? []).map((ph) => oneOf(ph, PHASES)))].filter(
      (ph): ph is Phase => ph !== undefined,
    ),
    design: defined({
      allocation: text(design?.designInfo?.allocation, 40),
      interventionModel: text(design?.designInfo?.interventionModel, 40),
      primaryPurpose: text(design?.designInfo?.primaryPurpose, 40),
      masking: text(design?.designInfo?.maskingInfo?.masking, 40),
      enrollment:
        typeof design?.enrollmentInfo?.count === 'number' ? design.enrollmentInfo.count : undefined,
    }),
    arms: (p?.armsInterventionsModule?.armGroups ?? []).flatMap((a): RegistryArm[] => {
      const label = text(a.label, 300);
      if (label === undefined) return [];
      return [
        {
          label,
          ...defined({ type: text(a.type, 40), description: text(a.description, 5000) }),
          interventions: strings(a.interventionNames),
        },
      ];
    }),
    interventions: (p?.armsInterventionsModule?.interventions ?? []).flatMap(
      (i): RegistryIntervention[] => {
        const name = text(i.name, 300);
        if (name === undefined) return [];
        return [
          { name, ...defined({ type: text(i.type, 40), description: text(i.description, 5000) }) },
        ];
      },
    ),
    eligibility: {
      criteria,
      sex: oneOf(elig?.sex, ['ALL', 'FEMALE', 'MALE'] as const) ?? 'ALL',
      ...defined({
        minimumAge: text(elig?.minimumAge, 40),
        maximumAge: text(elig?.maximumAge, 40),
      }),
      stdAges: strings(elig?.stdAges, 40),
      ...(typeof elig?.healthyVolunteers === 'boolean'
        ? { healthyVolunteers: elig.healthyVolunteers }
        : {}),
    },
    description: defined({
      brief: text(p?.descriptionModule?.briefSummary, 20_000),
      detailed: text(p?.descriptionModule?.detailedDescription, 50_000),
    }),
    sites,
  };
}

// ---------- scope (version 1: adults, US sites, breast cancer and NSCLC) ----------

export type OutOfScopeReason =
  'NOT_RECRUITING' | 'NOT_INTERVENTIONAL' | 'NOT_ADULT' | 'NO_US_SITE' | 'NO_CANCER_MATCH';

export type ScopeDecision =
  | { readonly inScope: true; readonly cancers: readonly Cancer[] }
  | { readonly inScope: false; readonly reasons: readonly OutOfScopeReason[] };

const OPEN_SITE: readonly Site['status'][] = ['RECRUITING', 'NOT_YET_RECRUITING'];
const CANCER_WORD = /(cancer|carcinoma|neoplasm|tumou?r|malignan|metasta|adenocarcinoma)/i;
const BREAST = /\bbreast\b|\btnbc\b/i;
const NSCLC = /\bnon[-\s]?small[-\s]?cell\b|\bnsclc\b/i;
const LUNG = /\blung\b/i;
const SMALL_CELL = /\bsmall[-\s]?cell\b|\bsclc\b/i;

/**
 * Which version 1 cancers a study's conditions name. "Lung cancer" without a cell type counts as
 * NSCLC (most lung cancers are), while small-cell lung cancer alone does not; the compiler then
 * sets the trial's exact `scope`, and gate G5 rejects a program whose scope is empty.
 */
export function cancersOf(
  s: Pick<RegistryStudy, 'conditions' | 'keywords' | 'meshTerms' | 'title'>,
): Cancer[] {
  const terms = [...s.conditions, ...s.meshTerms, ...s.keywords, s.title];
  const found = new Set<Cancer>();
  for (const t of terms) {
    if (BREAST.test(t) && (CANCER_WORD.test(t) || /\btnbc\b/i.test(t))) found.add('BREAST');
    if (NSCLC.test(t)) found.add('NSCLC');
    else if (LUNG.test(t) && CANCER_WORD.test(t) && !SMALL_CELL.test(t)) found.add('NSCLC');
  }
  return CANCERS.filter((c) => found.has(c));
}

export function classifyScope(s: RegistryStudy): ScopeDecision {
  const reasons: OutOfScopeReason[] = [];
  if (s.overallStatus !== 'RECRUITING') reasons.push('NOT_RECRUITING');
  if (s.studyType !== 'INTERVENTIONAL') reasons.push('NOT_INTERVENTIONAL');
  // A study that lists no age group is kept: the compiler's age predicate and gate G2 decide.
  const ages = s.eligibility.stdAges;
  if (ages.length > 0 && !ages.includes('ADULT') && !ages.includes('OLDER_ADULT'))
    reasons.push('NOT_ADULT');
  if (!s.sites.some((site) => OPEN_SITE.includes(site.status))) reasons.push('NO_US_SITE');
  const cancers = cancersOf(s);
  if (cancers.length === 0) reasons.push('NO_CANCER_MATCH');
  return reasons.length === 0 ? { inScope: true, cancers } : { inScope: false, reasons };
}
