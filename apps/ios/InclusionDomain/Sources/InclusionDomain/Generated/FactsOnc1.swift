// generated from packages/schema/schemas/facts-onc-1.schema.json by `pnpm schema:generate`: do not edit

public enum FactKind: String, Sendable { case integer, number, `enum`, boolean, date, set }

/// One facts-onc-1 fact. See apps/web/src/domain/engine/catalog.ts for each field's meaning.
public struct FactDef: Sendable, Equatable {
    public let id: String
    public let n: Int
    public let area: String
    public let kind: FactKind
    public let domain: [String]
    public let minimum: Double?
    public let maximum: Double?
    public let unit: String?
    public let step: Double
    public let maxAgeMonths: Int?
    public let deidName: String?
    public let implies: [String: [String]]
    public let qualifiers: [String]
}

/// Every fact of facts-onc-1, in summary-line order.
public let factsOnc1: [FactDef] = [
    FactDef(id: "age_years", n: 1, area: "BASICS", kind: .integer, domain: [], minimum: 0.0, maximum: 130.0, unit: "years", step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "sex_at_birth", n: 2, area: "BASICS", kind: .enum, domain: ["FEMALE", "MALE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "pregnancy_status", n: 3, area: "BASICS", kind: .enum, domain: ["PREGNANT", "NOT_PREGNANT", "NOT_APPLICABLE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "primary_cancer", n: 4, area: "DIAGNOSIS", kind: .enum, domain: ["BREAST", "NSCLC"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "histology", n: 5, area: "DIAGNOSIS", kind: .enum, domain: ["DUCTAL", "LOBULAR", "OTHER_BREAST", "ADENOCARCINOMA", "SQUAMOUS", "LARGE_CELL", "NSCLC_NOS", "OTHER_LUNG"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "stage", n: 6, area: "DIAGNOSIS", kind: .enum, domain: ["I", "II", "IIIA", "IIIB", "IIIC", "IV"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "metastatic_sites", n: 7, area: "DIAGNOSIS", kind: .set, domain: ["BONE", "LIVER", "LUNG", "PLEURA", "BRAIN", "LEPTOMENINGES", "DISTANT_LYMPH_NODES", "ADRENAL", "SKIN_SOFT_TISSUE", "OTHER"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "brain_mets_status", n: 8, area: "DIAGNOSIS", kind: .enum, domain: ["NONE", "TREATED_STABLE", "ACTIVE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "measurable_disease", n: 9, area: "DIAGNOSIS", kind: .boolean, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "diagnosis_date", n: 10, area: "DIAGNOSIS", kind: .date, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: "months_since_diagnosis", implies: [:], qualifiers: []),
    FactDef(id: "er_status", n: 11, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["POSITIVE", "LOW", "NEGATIVE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "pr_status", n: 12, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["POSITIVE", "NEGATIVE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "her2_status", n: 13, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["NEGATIVE", "LOW", "POSITIVE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: ["IHC 0", "IHC 1+", "IHC 2+/ISH-negative", "IHC 2+/ISH-positive", "IHC 3+", "ISH-positive"]),
    FactDef(id: "germline_brca", n: 14, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["BRCA1", "BRCA2", "NEGATIVE"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "pik3ca_status", n: 15, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["MUTATED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "esr1_status", n: 16, area: "BREAST_BIOMARKERS", kind: .enum, domain: ["MUTATED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "egfr_status", n: 17, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["EXON19_DEL", "L858R", "EXON20_INS", "OTHER_MUTATION", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "alk_status", n: 18, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["REARRANGED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "ros1_status", n: 19, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["REARRANGED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "kras_g12c_status", n: 20, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["DETECTED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "braf_v600e_status", n: 21, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["DETECTED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "met_exon14_status", n: 22, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["DETECTED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "ret_status", n: 23, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["REARRANGED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "ntrk_status", n: 24, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["REARRANGED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "erbb2_status", n: 25, area: "LUNG_BIOMARKERS", kind: .enum, domain: ["MUTATED", "NOT_DETECTED"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "pdl1_tps_percent", n: 26, area: "LUNG_BIOMARKERS", kind: .integer, domain: [], minimum: 0.0, maximum: 100.0, unit: "%", step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "prior_lines_metastatic", n: 27, area: "TREATMENT", kind: .integer, domain: [], minimum: 0.0, maximum: 30.0, unit: "lines", step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "prior_therapy_classes", n: 28, area: "TREATMENT", kind: .set, domain: ["CHEMOTHERAPY", "PLATINUM", "TAXANE", "ANTHRACYCLINE", "ANTIMETABOLITE", "ENDOCRINE", "AROMATASE_INHIBITOR", "SERD", "CDK46_INHIBITOR", "ANTI_HER2", "ANTI_HER2_ANTIBODY", "ANTI_HER2_TKI", "ADC", "ADC_TOPO1", "ADC_OTHER", "PD1_PDL1_INHIBITOR", "CTLA4_INHIBITOR", "EGFR_TKI", "ALK_TKI", "KRAS_G12C_INHIBITOR", "MET_INHIBITOR", "RET_INHIBITOR", "PARP_INHIBITOR", "PI3K_AKT_MTOR_INHIBITOR", "ANTI_VEGF", "OTHER_TARGETED", "INVESTIGATIONAL"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: ["PLATINUM": ["CHEMOTHERAPY"], "TAXANE": ["CHEMOTHERAPY"], "ANTHRACYCLINE": ["CHEMOTHERAPY"], "ANTIMETABOLITE": ["CHEMOTHERAPY"], "AROMATASE_INHIBITOR": ["ENDOCRINE"], "SERD": ["ENDOCRINE"], "ANTI_HER2_ANTIBODY": ["ANTI_HER2"], "ANTI_HER2_TKI": ["ANTI_HER2"], "ADC_TOPO1": ["ADC"], "ADC_OTHER": ["ADC"]], qualifiers: []),
    FactDef(id: "last_systemic_therapy_date", n: 29, area: "TREATMENT", kind: .date, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: "months_since_last_systemic_therapy", implies: [:], qualifiers: []),
    FactDef(id: "last_chemotherapy_date", n: 30, area: "TREATMENT", kind: .date, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: "months_since_last_chemotherapy", implies: [:], qualifiers: []),
    FactDef(id: "prior_radiation", n: 31, area: "TREATMENT", kind: .boolean, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "last_radiation_date", n: 32, area: "TREATMENT", kind: .date, domain: [], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: "months_since_last_radiation", implies: [:], qualifiers: []),
    FactDef(id: "ecog", n: 33, area: "FUNCTION_AND_LABS", kind: .integer, domain: [], minimum: 0.0, maximum: 4.0, unit: "ECOG", step: 1.0, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "lvef_percent", n: 34, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 100.0, unit: "%", step: 1.0, maxAgeMonths: 6, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "anc", n: 35, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 100.0, unit: "10^9/L", step: 0.1, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "platelets", n: 36, area: "FUNCTION_AND_LABS", kind: .integer, domain: [], minimum: 0.0, maximum: 2000.0, unit: "10^9/L", step: 1.0, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "hemoglobin", n: 37, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 25.0, unit: "g/dL", step: 0.1, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "creatinine_clearance", n: 38, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 300.0, unit: "mL/min", step: 1.0, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "estimated_gfr", n: 39, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 300.0, unit: "mL/min/1.73m2", step: 1.0, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "bilirubin_x_uln", n: 40, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 50.0, unit: "xULN", step: 0.1, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "ast_x_uln", n: 41, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 100.0, unit: "xULN", step: 0.1, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "alt_x_uln", n: 42, area: "FUNCTION_AND_LABS", kind: .number, domain: [], minimum: 0.0, maximum: 100.0, unit: "xULN", step: 0.1, maxAgeMonths: 3, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "conditions", n: 43, area: "CONDITIONS", kind: .set, domain: ["HIV", "HEPATITIS_B", "HEPATITIS_C", "AUTOIMMUNE_DISEASE_ACTIVE", "INTERSTITIAL_LUNG_DISEASE", "OTHER_CANCER_5Y", "ORGAN_TRANSPLANT", "CARDIAC_DISEASE_SIGNIFICANT", "UNCONTROLLED_INFECTION"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
    FactDef(id: "allergies", n: 44, area: "CONDITIONS", kind: .set, domain: ["MONOCLONAL_ANTIBODY", "PLATINUM", "TAXANE", "CONTRAST_MEDIA", "OTHER"], minimum: nil, maximum: nil, unit: nil, step: 1.0, maxAgeMonths: nil, deidName: nil, implies: [:], qualifiers: []),
]
