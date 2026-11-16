// Criteria Pressure Map (ECO-02): which kinds of eligibility rule most often shut real patients
// out, without collecting anything about any patient.
//
// Method (local differential privacy, k-ary randomized response):
// - After a screening, and only with the person's opt-in, the device finds ONE category: the kind
//   of rule that most often made trials "Not a match" for them.
// - It reports that category with probability p = e^ε / (e^ε + k − 1), and otherwise one of the
//   other k − 1 categories uniformly at random. So any single report is deniable: it is the truth
//   only with probability p (about 31% here), and the server cannot tell which reports are true.
// - The server keeps only per-category totals. With n reports and c_j reports of category j, an
//   unbiased estimate of how many devices truly had category j is
//       (c_j − n·q) / (p − q),   where q = (1 − p) / (k − 1).
// - The device draws its randomized answer once per true category and resends that same answer
//   (permanent randomized response, as in RAPPOR), so weekly reports don't add up: the privacy cost
//   is bounded by the number of distinct categories a device ever reports, not by how often.
// - The privacy guarantee is the randomization on the device: the server sees each (randomized)
//   report and the raw totals are public. Hiding small estimates (MIN_REPORTS, MIN_ESTIMATE) is a
//   display rule against over-reading noise, not a privacy mechanism.
// - Known limit: reports need a signed-in account, App Check and at most one per account a week,
//   but many accounts could still skew the public totals.
// Shared by the web app (randomizes and displays) and Cloud Functions (validates and counts).

export const PRESSURE_CATEGORIES = [
  'PRIOR_TREATMENT',
  'TIME_SINCE_TREATMENT',
  'BRAIN_METASTASES',
  'PERFORMANCE_STATUS',
  'BLOOD_COUNTS',
  'ORGAN_FUNCTION',
  'BIOMARKER',
  'STAGE_OR_TYPE',
  'OTHER_CONDITIONS',
  'AGE_OR_SEX',
] as const;

export type PressureCategory = (typeof PRESSURE_CATEGORIES)[number];

/** The privacy parameter ε (ln 4): each report is the truth with probability ≈ 0.31. */
export const PRESSURE_EPSILON = Math.log(4);
/** Below this many reports in total, nothing is shown. */
export const PRESSURE_MIN_REPORTS = 50;
/** Categories estimated below this count are suppressed. */
export const PRESSURE_MIN_ESTIMATE = 10;
/** A device reports at most once in this many days. */
export const PRESSURE_REPORT_INTERVAL_DAYS = 7;
/** Version of the method; the totals document is keyed by it so methods never mix. */
export const PRESSURE_METHOD = 'rr-k10-ln4-v1';

const K = PRESSURE_CATEGORIES.length;

export function isPressureCategory(x: unknown): x is PressureCategory {
  return typeof x === 'string' && (PRESSURE_CATEGORIES as readonly string[]).includes(x);
}

/** Probability that a report is the true category. */
export function truthProbability(epsilon = PRESSURE_EPSILON): number {
  const e = Math.exp(epsilon);
  return e / (e + K - 1);
}

/** Which category each fact's rules belong to. Unlisted facts don't count as a blocker. */
const FACT_CATEGORY: Readonly<Record<string, PressureCategory>> = {
  prior_therapy_classes: 'PRIOR_TREATMENT',
  prior_lines_metastatic: 'PRIOR_TREATMENT',
  prior_radiation: 'PRIOR_TREATMENT',
  last_systemic_therapy_date: 'TIME_SINCE_TREATMENT',
  last_chemotherapy_date: 'TIME_SINCE_TREATMENT',
  last_radiation_date: 'TIME_SINCE_TREATMENT',
  brain_mets_status: 'BRAIN_METASTASES',
  ecog: 'PERFORMANCE_STATUS',
  anc: 'BLOOD_COUNTS',
  platelets: 'BLOOD_COUNTS',
  hemoglobin: 'BLOOD_COUNTS',
  lvef_percent: 'ORGAN_FUNCTION',
  creatinine_clearance: 'ORGAN_FUNCTION',
  estimated_gfr: 'ORGAN_FUNCTION',
  bilirubin_x_uln: 'ORGAN_FUNCTION',
  ast_x_uln: 'ORGAN_FUNCTION',
  alt_x_uln: 'ORGAN_FUNCTION',
  er_status: 'BIOMARKER',
  pr_status: 'BIOMARKER',
  her2_status: 'BIOMARKER',
  germline_brca: 'BIOMARKER',
  pik3ca_status: 'BIOMARKER',
  esr1_status: 'BIOMARKER',
  egfr_status: 'BIOMARKER',
  alk_status: 'BIOMARKER',
  ros1_status: 'BIOMARKER',
  kras_g12c_status: 'BIOMARKER',
  braf_v600e_status: 'BIOMARKER',
  met_exon14_status: 'BIOMARKER',
  ret_status: 'BIOMARKER',
  ntrk_status: 'BIOMARKER',
  erbb2_status: 'BIOMARKER',
  pdl1_tps_percent: 'BIOMARKER',
  primary_cancer: 'STAGE_OR_TYPE',
  histology: 'STAGE_OR_TYPE',
  stage: 'STAGE_OR_TYPE',
  metastatic_sites: 'STAGE_OR_TYPE',
  measurable_disease: 'STAGE_OR_TYPE',
  diagnosis_date: 'STAGE_OR_TYPE',
  conditions: 'OTHER_CONDITIONS',
  allergies: 'OTHER_CONDITIONS',
  pregnancy_status: 'OTHER_CONDITIONS',
  age_years: 'AGE_OR_SEX',
  sex_at_birth: 'AGE_OR_SEX',
};

export function factCategory(factId: string): PressureCategory | null {
  return FACT_CATEGORY[factId] ?? null;
}

/**
 * The category that blocked the most trials. Input: for each trial that was not a match, the
 * facts read by the rules it failed. A trial counts once per category. Ties break by list order,
 * so the result is deterministic. null when nothing was blocked by a known category.
 */
export function topBlocker(
  failedFactsPerTrial: readonly (readonly string[])[],
): PressureCategory | null {
  const counts = new Map<PressureCategory, number>();
  for (const facts of failedFactsPerTrial) {
    const cats = new Set(facts.map(factCategory).filter((c): c is PressureCategory => c !== null));
    for (const c of cats) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  let best: PressureCategory | null = null;
  for (const c of PRESSURE_CATEGORIES) {
    const n = counts.get(c) ?? 0;
    if (n > 0 && (best === null || n > (counts.get(best) ?? 0))) best = c;
  }
  return best;
}

/**
 * k-ary randomized response. `random` returns numbers in [0, 1) (crypto-backed on the device;
 * injected so tests are deterministic).
 */
export function randomize(
  truth: PressureCategory,
  random: () => number,
  epsilon = PRESSURE_EPSILON,
): PressureCategory {
  if (random() < truthProbability(epsilon)) return truth;
  const others = PRESSURE_CATEGORIES.filter((c) => c !== truth);
  const i = Math.min(others.length - 1, Math.floor(random() * others.length));
  return others[i] as PressureCategory;
}

export interface PressureEstimate {
  readonly category: PressureCategory;
  /** Estimated share of reporting devices whose top blocker is this category, 0–1. */
  readonly share: number;
  /** Estimated number of devices. */
  readonly estimate: number;
}

export interface PressureMap {
  readonly reports: number;
  /** false when there are too few reports to show anything. */
  readonly enough: boolean;
  /** Shown categories, largest first; suppressed ones are left out. */
  readonly categories: readonly PressureEstimate[];
  readonly suppressed: number;
}

/** Debiases raw totals into estimates, with suppression. */
export function estimatePressure(
  counts: Readonly<Partial<Record<string, number>>>,
  epsilon = PRESSURE_EPSILON,
): PressureMap {
  const raw = PRESSURE_CATEGORIES.map((c) => {
    const v = counts[c];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  });
  const n = raw.reduce((a, b) => a + b, 0);
  if (n < PRESSURE_MIN_REPORTS) return { reports: n, enough: false, categories: [], suppressed: 0 };
  const p = truthProbability(epsilon);
  const q = (1 - p) / (K - 1);
  const est = raw.map((c) => Math.max(0, (c - n * q) / (p - q)));
  const total = est.reduce((a, b) => a + b, 0) || 1;
  const shown: PressureEstimate[] = [];
  let suppressed = 0;
  PRESSURE_CATEGORIES.forEach((category, i) => {
    const e = est[i] ?? 0;
    if (e < PRESSURE_MIN_ESTIMATE) {
      suppressed++;
      return;
    }
    shown.push({ category, estimate: Math.round(e), share: e / total });
  });
  shown.sort((a, b) => b.estimate - a.estimate || a.category.localeCompare(b.category));
  return { reports: n, enough: true, categories: shown, suppressed };
}
