/* generated from packages/schema/schemas: do not edit */

/**
 * facts-onc-1: the shared vocabulary that compiled trials and patient records both map into (architecture §8.1, description §6.4). Version 1 covers adult breast cancer and non-small-cell lung cancer. A fact that is not known is absent from the document; there is no UNKNOWN value. `x-fact` carries the metadata the engines need: `n` (stable summary line number), `unit`, `step` (one unit, used by One Fact Away), `maxAgeMonths` (older values evaluate as unknown), `deidName` (date facts appear in the de-identified summary only as whole months since the date) and `implies` (set members that imply others).
 */
export interface FactsOnc1 {
  age_years?: Fact;
  sex_at_birth?: Fact1;
  pregnancy_status?: Fact2;
  primary_cancer?: Fact3;
  histology?: Fact4;
  stage?: Fact5;
  metastatic_sites?: Fact6;
  brain_mets_status?: Fact7;
  measurable_disease?: Fact8;
  diagnosis_date?: Fact9;
  er_status?: Fact10;
  pr_status?: Fact11;
  her2_status?: Fact12;
  germline_brca?: Fact13;
  pik3ca_status?: Fact14;
  esr1_status?: Fact15;
  egfr_status?: Fact16;
  alk_status?: Fact17;
  ros1_status?: Fact18;
  kras_g12c_status?: Fact19;
  braf_v600e_status?: Fact20;
  met_exon14_status?: Fact21;
  ret_status?: Fact22;
  ntrk_status?: Fact23;
  erbb2_status?: Fact24;
  pdl1_tps_percent?: Fact25;
  prior_lines_metastatic?: Fact26;
  prior_therapy_classes?: Fact27;
  last_systemic_therapy_date?: Fact28;
  last_chemotherapy_date?: Fact29;
  prior_radiation?: Fact30;
  last_radiation_date?: Fact31;
  ecog?: Fact32;
  lvef_percent?: Fact33;
  anc?: Fact34;
  platelets?: Fact35;
  hemoglobin?: Fact36;
  creatinine_clearance?: Fact37;
  estimated_gfr?: Fact38;
  bilirubin_x_uln?: Fact39;
  ast_x_uln?: Fact40;
  alt_x_uln?: Fact41;
  conditions?: Fact42;
  allergies?: Fact43;
}
export interface Fact {
  value: number;
}
export interface Fact1 {
  value: "FEMALE" | "MALE";
}
export interface Fact2 {
  value: "PREGNANT" | "NOT_PREGNANT" | "NOT_APPLICABLE";
}
export interface Fact3 {
  value: "BREAST" | "NSCLC";
}
export interface Fact4 {
  value:
    "DUCTAL" | "LOBULAR" | "OTHER_BREAST" | "ADENOCARCINOMA" | "SQUAMOUS" | "LARGE_CELL" | "NSCLC_NOS" | "OTHER_LUNG";
}
export interface Fact5 {
  value: "I" | "II" | "IIIA" | "IIIB" | "IIIC" | "IV";
}
export interface Fact6 {
  value: (
    | "BONE"
    | "LIVER"
    | "LUNG"
    | "PLEURA"
    | "BRAIN"
    | "LEPTOMENINGES"
    | "DISTANT_LYMPH_NODES"
    | "ADRENAL"
    | "SKIN_SOFT_TISSUE"
    | "OTHER"
  )[];
  complete?: boolean;
}
export interface Fact7 {
  value: "NONE" | "TREATED_STABLE" | "ACTIVE";
}
export interface Fact8 {
  value: boolean;
}
export interface Fact9 {
  value: string;
}
export interface Fact10 {
  value: "POSITIVE" | "LOW" | "NEGATIVE";
}
export interface Fact11 {
  value: "POSITIVE" | "NEGATIVE";
}
export interface Fact12 {
  value: "NEGATIVE" | "LOW" | "POSITIVE";
  qualifier?: "IHC 0" | "IHC 1+" | "IHC 2+/ISH-negative" | "IHC 2+/ISH-positive" | "IHC 3+" | "ISH-positive";
}
export interface Fact13 {
  value: "BRCA1" | "BRCA2" | "NEGATIVE";
}
export interface Fact14 {
  value: "MUTATED" | "NOT_DETECTED";
}
export interface Fact15 {
  value: "MUTATED" | "NOT_DETECTED";
}
export interface Fact16 {
  value: "EXON19_DEL" | "L858R" | "EXON20_INS" | "OTHER_MUTATION" | "NOT_DETECTED";
}
export interface Fact17 {
  value: "REARRANGED" | "NOT_DETECTED";
}
export interface Fact18 {
  value: "REARRANGED" | "NOT_DETECTED";
}
export interface Fact19 {
  value: "DETECTED" | "NOT_DETECTED";
}
export interface Fact20 {
  value: "DETECTED" | "NOT_DETECTED";
}
export interface Fact21 {
  value: "DETECTED" | "NOT_DETECTED";
}
export interface Fact22 {
  value: "REARRANGED" | "NOT_DETECTED";
}
export interface Fact23 {
  value: "REARRANGED" | "NOT_DETECTED";
}
export interface Fact24 {
  value: "MUTATED" | "NOT_DETECTED";
}
export interface Fact25 {
  value: number;
}
export interface Fact26 {
  value: number;
}
export interface Fact27 {
  value: (
    | "CHEMOTHERAPY"
    | "PLATINUM"
    | "TAXANE"
    | "ANTHRACYCLINE"
    | "ANTIMETABOLITE"
    | "ENDOCRINE"
    | "AROMATASE_INHIBITOR"
    | "SERD"
    | "CDK46_INHIBITOR"
    | "ANTI_HER2"
    | "ANTI_HER2_ANTIBODY"
    | "ANTI_HER2_TKI"
    | "ADC"
    | "ADC_TOPO1"
    | "ADC_OTHER"
    | "PD1_PDL1_INHIBITOR"
    | "CTLA4_INHIBITOR"
    | "EGFR_TKI"
    | "ALK_TKI"
    | "KRAS_G12C_INHIBITOR"
    | "MET_INHIBITOR"
    | "RET_INHIBITOR"
    | "PARP_INHIBITOR"
    | "PI3K_AKT_MTOR_INHIBITOR"
    | "ANTI_VEGF"
    | "OTHER_TARGETED"
    | "INVESTIGATIONAL"
  )[];
  complete?: boolean;
}
export interface Fact28 {
  value: string;
}
export interface Fact29 {
  value: string;
}
export interface Fact30 {
  value: boolean;
}
export interface Fact31 {
  value: string;
}
export interface Fact32 {
  value: number;
}
export interface Fact33 {
  value: number;
}
export interface Fact34 {
  value: number;
}
export interface Fact35 {
  value: number;
}
export interface Fact36 {
  value: number;
}
export interface Fact37 {
  value: number;
}
export interface Fact38 {
  value: number;
}
export interface Fact39 {
  value: number;
}
export interface Fact40 {
  value: number;
}
export interface Fact41 {
  value: number;
}
export interface Fact42 {
  value: (
    | "HIV"
    | "HEPATITIS_B"
    | "HEPATITIS_C"
    | "AUTOIMMUNE_DISEASE_ACTIVE"
    | "INTERSTITIAL_LUNG_DISEASE"
    | "OTHER_CANCER_5Y"
    | "ORGAN_TRANSPLANT"
    | "CARDIAC_DISEASE_SIGNIFICANT"
    | "UNCONTROLLED_INFECTION"
  )[];
  complete?: boolean;
}
export interface Fact43 {
  value: ("MONOCLONAL_ANTIBODY" | "PLATINUM" | "TAXANE" | "CONTRAST_MEDIA" | "OTHER")[];
  complete?: boolean;
}
