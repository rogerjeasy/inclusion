// generated from packages/schema/schemas/facts-onc-1.schema.json by `pnpm schema:generate`: do not edit
package app.inclusion.domain.generated

enum class FactKind { INTEGER, NUMBER, ENUM, BOOLEAN, DATE, SET }

/** One facts-onc-1 fact. See apps/web/src/domain/engine/catalog.ts for each field's meaning. */
data class FactDef(
    val id: String,
    val n: Int,
    val area: String,
    val kind: FactKind,
    val domain: List<String>,
    val minimum: Double?,
    val maximum: Double?,
    val unit: String?,
    val step: Double,
    val maxAgeMonths: Int?,
    val deidName: String?,
    val implies: Map<String, List<String>>,
    val qualifiers: List<String>,
)

/** Every fact of facts-onc-1, in summary-line order. */
object FactsOnc1 {
    val facts: List<FactDef> = listOf(
        FactDef("age_years", 1, "BASICS", FactKind.INTEGER, listOf(), 0.0, 130.0, "years", 1.0, null, null, mapOf(), listOf()),
        FactDef("sex_at_birth", 2, "BASICS", FactKind.ENUM, listOf("FEMALE", "MALE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("pregnancy_status", 3, "BASICS", FactKind.ENUM, listOf("PREGNANT", "NOT_PREGNANT", "NOT_APPLICABLE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("primary_cancer", 4, "DIAGNOSIS", FactKind.ENUM, listOf("BREAST", "NSCLC"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("histology", 5, "DIAGNOSIS", FactKind.ENUM, listOf("DUCTAL", "LOBULAR", "OTHER_BREAST", "ADENOCARCINOMA", "SQUAMOUS", "LARGE_CELL", "NSCLC_NOS", "OTHER_LUNG"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("stage", 6, "DIAGNOSIS", FactKind.ENUM, listOf("I", "II", "IIIA", "IIIB", "IIIC", "IV"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("metastatic_sites", 7, "DIAGNOSIS", FactKind.SET, listOf("BONE", "LIVER", "LUNG", "PLEURA", "BRAIN", "LEPTOMENINGES", "DISTANT_LYMPH_NODES", "ADRENAL", "SKIN_SOFT_TISSUE", "OTHER"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("brain_mets_status", 8, "DIAGNOSIS", FactKind.ENUM, listOf("NONE", "TREATED_STABLE", "ACTIVE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("measurable_disease", 9, "DIAGNOSIS", FactKind.BOOLEAN, listOf(), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("diagnosis_date", 10, "DIAGNOSIS", FactKind.DATE, listOf(), null, null, null, 1.0, null, "months_since_diagnosis", mapOf(), listOf()),
        FactDef("er_status", 11, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("POSITIVE", "LOW", "NEGATIVE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("pr_status", 12, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("POSITIVE", "NEGATIVE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("her2_status", 13, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("NEGATIVE", "LOW", "POSITIVE"), null, null, null, 1.0, null, null, mapOf(), listOf("IHC 0", "IHC 1+", "IHC 2+/ISH-negative", "IHC 2+/ISH-positive", "IHC 3+", "ISH-positive")),
        FactDef("germline_brca", 14, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("BRCA1", "BRCA2", "NEGATIVE"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("pik3ca_status", 15, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("MUTATED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("esr1_status", 16, "BREAST_BIOMARKERS", FactKind.ENUM, listOf("MUTATED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("egfr_status", 17, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("EXON19_DEL", "L858R", "EXON20_INS", "OTHER_MUTATION", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("alk_status", 18, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("REARRANGED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("ros1_status", 19, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("REARRANGED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("kras_g12c_status", 20, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("DETECTED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("braf_v600e_status", 21, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("DETECTED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("met_exon14_status", 22, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("DETECTED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("ret_status", 23, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("REARRANGED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("ntrk_status", 24, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("REARRANGED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("erbb2_status", 25, "LUNG_BIOMARKERS", FactKind.ENUM, listOf("MUTATED", "NOT_DETECTED"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("pdl1_tps_percent", 26, "LUNG_BIOMARKERS", FactKind.INTEGER, listOf(), 0.0, 100.0, "%", 1.0, null, null, mapOf(), listOf()),
        FactDef("prior_lines_metastatic", 27, "TREATMENT", FactKind.INTEGER, listOf(), 0.0, 30.0, "lines", 1.0, null, null, mapOf(), listOf()),
        FactDef("prior_therapy_classes", 28, "TREATMENT", FactKind.SET, listOf("CHEMOTHERAPY", "PLATINUM", "TAXANE", "ANTHRACYCLINE", "ANTIMETABOLITE", "ENDOCRINE", "AROMATASE_INHIBITOR", "SERD", "CDK46_INHIBITOR", "ANTI_HER2", "ANTI_HER2_ANTIBODY", "ANTI_HER2_TKI", "ADC", "ADC_TOPO1", "ADC_OTHER", "PD1_PDL1_INHIBITOR", "CTLA4_INHIBITOR", "EGFR_TKI", "ALK_TKI", "KRAS_G12C_INHIBITOR", "MET_INHIBITOR", "RET_INHIBITOR", "PARP_INHIBITOR", "PI3K_AKT_MTOR_INHIBITOR", "ANTI_VEGF", "OTHER_TARGETED", "INVESTIGATIONAL"), null, null, null, 1.0, null, null, mapOf("PLATINUM" to listOf("CHEMOTHERAPY"), "TAXANE" to listOf("CHEMOTHERAPY"), "ANTHRACYCLINE" to listOf("CHEMOTHERAPY"), "ANTIMETABOLITE" to listOf("CHEMOTHERAPY"), "AROMATASE_INHIBITOR" to listOf("ENDOCRINE"), "SERD" to listOf("ENDOCRINE"), "ANTI_HER2_ANTIBODY" to listOf("ANTI_HER2"), "ANTI_HER2_TKI" to listOf("ANTI_HER2"), "ADC_TOPO1" to listOf("ADC"), "ADC_OTHER" to listOf("ADC")), listOf()),
        FactDef("last_systemic_therapy_date", 29, "TREATMENT", FactKind.DATE, listOf(), null, null, null, 1.0, null, "months_since_last_systemic_therapy", mapOf(), listOf()),
        FactDef("last_chemotherapy_date", 30, "TREATMENT", FactKind.DATE, listOf(), null, null, null, 1.0, null, "months_since_last_chemotherapy", mapOf(), listOf()),
        FactDef("prior_radiation", 31, "TREATMENT", FactKind.BOOLEAN, listOf(), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("last_radiation_date", 32, "TREATMENT", FactKind.DATE, listOf(), null, null, null, 1.0, null, "months_since_last_radiation", mapOf(), listOf()),
        FactDef("ecog", 33, "FUNCTION_AND_LABS", FactKind.INTEGER, listOf(), 0.0, 4.0, "ECOG", 1.0, 3, null, mapOf(), listOf()),
        FactDef("lvef_percent", 34, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 100.0, "%", 1.0, 6, null, mapOf(), listOf()),
        FactDef("anc", 35, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 100.0, "10^9/L", 0.1, 3, null, mapOf(), listOf()),
        FactDef("platelets", 36, "FUNCTION_AND_LABS", FactKind.INTEGER, listOf(), 0.0, 2000.0, "10^9/L", 1.0, 3, null, mapOf(), listOf()),
        FactDef("hemoglobin", 37, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 25.0, "g/dL", 0.1, 3, null, mapOf(), listOf()),
        FactDef("creatinine_clearance", 38, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 300.0, "mL/min", 1.0, 3, null, mapOf(), listOf()),
        FactDef("estimated_gfr", 39, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 300.0, "mL/min/1.73m2", 1.0, 3, null, mapOf(), listOf()),
        FactDef("bilirubin_x_uln", 40, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 50.0, "xULN", 0.1, 3, null, mapOf(), listOf()),
        FactDef("ast_x_uln", 41, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 100.0, "xULN", 0.1, 3, null, mapOf(), listOf()),
        FactDef("alt_x_uln", 42, "FUNCTION_AND_LABS", FactKind.NUMBER, listOf(), 0.0, 100.0, "xULN", 0.1, 3, null, mapOf(), listOf()),
        FactDef("conditions", 43, "CONDITIONS", FactKind.SET, listOf("HIV", "HEPATITIS_B", "HEPATITIS_C", "AUTOIMMUNE_DISEASE_ACTIVE", "INTERSTITIAL_LUNG_DISEASE", "OTHER_CANCER_5Y", "ORGAN_TRANSPLANT", "CARDIAC_DISEASE_SIGNIFICANT", "UNCONTROLLED_INFECTION"), null, null, null, 1.0, null, null, mapOf(), listOf()),
        FactDef("allergies", 44, "CONDITIONS", FactKind.SET, listOf("MONOCLONAL_ANTIBODY", "PLATINUM", "TAXANE", "CONTRAST_MEDIA", "OTHER"), null, null, null, 1.0, null, null, mapOf(), listOf()),
    )
}
