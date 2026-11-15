// FHIR R4 → fact candidates (mirror apps/web/src/records/fhir.ts, checked against the shared
// fixtures in packages/conformance/records). Deterministic, on the device, no network.
package app.inclusion.records

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import java.time.LocalDate
import java.util.Base64

data class FhirImport(
    val candidates: List<Candidate>,
    /** Free-text documents found, for the on-device Pathology Lens model pass. */
    val notes: List<NoteDoc>,
    val timeline: Timeline,
    val counts: Map<String, Int>,
)

class FhirInputError(val code: String) : Exception(code)

// ---------- JSON helpers ----------

private fun JsonElement?.obj(): JsonObject? = this as? JsonObject
private fun JsonElement?.arr(): List<JsonElement> = (this as? JsonArray).orEmpty()
private fun JsonObject?.o(k: String): JsonObject? = this?.get(k).obj()
private fun JsonObject?.a(k: String): List<JsonElement> = this?.get(k).arr()
private fun JsonObject?.s(k: String): String? = (this?.get(k) as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun JsonObject?.n(k: String): Double? = (this?.get(k) as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull

private val DATE10 = Regex("""^\d{4}-\d{2}-\d{2}""")
private fun date10(s: String?): String? = if (s != null && DATE10.containsMatchIn(s)) s.take(10) else null

private fun textOf(cc: JsonObject?): String =
    cc.s("text") ?: cc.a("coding").firstNotNullOfOrNull { it.obj().s("display") } ?: ""

private fun codesOf(cc: JsonObject?, system: Regex): List<String> =
    cc.a("coding").mapNotNull { c ->
        val o = c.obj()
        val sys = o.s("system")
        val code = o.s("code")
        if (sys != null && system.containsMatchIn(sys) && !code.isNullOrEmpty()) code else null
    }

private val ICD10 = Regex("icd-?10", RegexOption.IGNORE_CASE)
private val SNOMED = Regex("snomed", RegexOption.IGNORE_CASE)
private val LOINC = Regex("loinc", RegexOption.IGNORE_CASE)
private val RXNORM = Regex("rxnorm", RegexOption.IGNORE_CASE)

private fun JsonObject.type(): String = s("resourceType") ?: ""
private fun ref(r: JsonObject): String? = r.s("id")?.let { "${r.type()}/$it" }

private fun src(document: DocumentKind, r: JsonObject, quote: String, d: String? = null, title: String? = null) =
    FactSource(document, title = title?.takeIf { it.isNotEmpty() }, date = d, quote = quote, ref = ref(r))

private fun ci(p: String) = Regex(p, RegexOption.IGNORE_CASE)

// ---------- Patient ----------

fun ageOn(birth: String, now: String): Int {
    val b = LocalDate.parse(birth)
    val n = LocalDate.parse(now)
    return n.year - b.year - if (n.monthValue < b.monthValue || (n.monthValue == b.monthValue && n.dayOfMonth < b.dayOfMonth)) 1 else 0
}

private fun mapPatient(p: JsonObject, now: String): List<Candidate> {
    val out = ArrayList<Candidate>()
    date10(p.s("birthDate"))?.let { birth ->
        out += Candidate("age_years", V.num(ageOn(birth, now)), FactMethod.DETERMINISTIC, src(DocumentKind.DEMOGRAPHICS, p, "birthDate: ${p.s("birthDate")}"))
    }
    val g = p.s("gender")
    if (g == "female" || g == "male") {
        out += Candidate("sex_at_birth", V.text(if (g == "female") "FEMALE" else "MALE"), FactMethod.DETERMINISTIC, src(DocumentKind.DEMOGRAPHICS, p, "gender: $g"))
    }
    return out
}

// ---------- Conditions ----------

private fun primaryOf(c: JsonObject): String? {
    val code = c.o("code")
    val icd = codesOf(code, ICD10)
    if (icd.any { ci("^C50").containsMatchIn(it) }) return "BREAST"
    if (icd.any { ci("^C34").containsMatchIn(it) }) return "NSCLC"
    val sct = codesOf(code, SNOMED)
    if (sct.any { it in setOf("254837009", "372064008", "408643008", "1157144003") }) return "BREAST"
    if (sct.any { it in setOf("254637007", "1078281000119106", "424132000", "35917007") }) return "NSCLC"
    val t = textOf(code).lowercase()
    if (Regex("secondary|metasta(?:sis|ses|tic) (?:to|of)").containsMatchIn(t)) return null
    if (Regex("breast").containsMatchIn(t) && Regex("cancer|carcinoma|neoplasm|malignan").containsMatchIn(t)) return "BREAST"
    if (Regex("non[- ]?small[- ]cell|nsclc|lung adenocarcinoma|squamous cell carcinoma of (?:the )?lung").containsMatchIn(t)) return "NSCLC"
    return null
}

private val HISTOLOGY = listOf(
    ci("lobular") to "LOBULAR",
    ci("ductal") to "DUCTAL",
    ci("large[- ]cell") to "LARGE_CELL",
    ci("squamous") to "SQUAMOUS",
    ci("adenocarcinoma") to "ADENOCARCINOMA",
)

private val STAGE = ci("""\bstage\s*(IV[ABC]?|III\s?[ABC]|II[AB]?|I[AB]?)\b""")

private val MET_ICD = listOf(
    "^C79\\.5" to "BONE", "^C78\\.7" to "LIVER", "^C78\\.0" to "LUNG", "^C78\\.2" to "PLEURA",
    "^C79\\.31" to "BRAIN", "^C79\\.32" to "LEPTOMENINGES", "^C79\\.4" to "BRAIN", "^C77" to "DISTANT_LYMPH_NODES",
    "^C79\\.7" to "ADRENAL", "^C79\\.2" to "SKIN_SOFT_TISSUE",
).map { Regex(it.first) to it.second }

private val MET_TEXT = listOf(
    """\bbone|osseous|skeletal""" to "BONE", """\bliver|hepatic""" to "LIVER", """\bpleura""" to "PLEURA",
    """\blepto ?mening""" to "LEPTOMENINGES", """\bbrain|cerebr|intracranial""" to "BRAIN",
    """\blymph node""" to "DISTANT_LYMPH_NODES", """\badrenal""" to "ADRENAL", """\bskin|soft tissue""" to "SKIN_SOFT_TISSUE",
    """\blung|pulmonary""" to "LUNG",
).map { ci(it.first) to it.second }

private fun metSiteOf(c: JsonObject): String? {
    for (code in codesOf(c.o("code"), ICD10)) for ((re, site) in MET_ICD) if (re.containsMatchIn(code)) return site
    val t = textOf(c.o("code"))
    if (!ci("secondary|metasta").containsMatchIn(t)) return null
    for ((re, site) in MET_TEXT) if (re.containsMatchIn(t)) return site
    return "OTHER"
}

private val COMORBID = listOf(
    Triple(Regex("^(B20|Z21)"), ci("""\bHIV\b"""), "HIV"),
    Triple(Regex("""^(B16|B18\.[01]|B19\.1)"""), ci("hepatitis b"), "HEPATITIS_B"),
    Triple(Regex("""^(B17\.1|B18\.2|B19\.2)"""), ci("hepatitis c"), "HEPATITIS_C"),
    Triple(Regex("^J84"), ci("interstitial lung disease|pneumonitis|pulmonary fibrosis"), "INTERSTITIAL_LUNG_DISEASE"),
    Triple(Regex("^Z94"), ci("transplant"), "ORGAN_TRANSPLANT"),
    Triple(Regex("^(I50|I21|I22)"), ci("heart failure|myocardial infarction"), "CARDIAC_DISEASE_SIGNIFICANT"),
)

private fun isActive(c: JsonObject): Boolean {
    val s = c.o("clinicalStatus").a("coding").firstOrNull().obj().s("code")
    return s == null || s == "active" || s == "recurrence" || s == "relapse"
}

private data class ConditionFacts(val candidates: List<Candidate>, val metastaticSince: String?)

private fun mapConditions(conditions: List<JsonObject>): ConditionFacts {
    val out = ArrayList<Candidate>()
    data class Met(val site: String, val c: JsonObject, val quote: String, val d: String?)
    data class Co(val value: String, val c: JsonObject, val quote: String)
    val metSites = ArrayList<Met>()
    val comorbid = ArrayList<Co>()
    var metOnset: String? = null
    var stageIvOnset: String? = null
    for (c in conditions) {
        val label = textOf(c.o("code"))
        val time = date10(c.s("onsetDateTime")) ?: date10(c.s("recordedDate"))
        val primary = primaryOf(c)
        if (primary != null) {
            out += Candidate("primary_cancer", V.text(primary), FactMethod.DETERMINISTIC, src(DocumentKind.DIAGNOSIS, c, label, time))
            if (time != null) out += Candidate("diagnosis_date", V.text(time), FactMethod.DETERMINISTIC, src(DocumentKind.DIAGNOSIS, c, label, time))
            HISTOLOGY.firstOrNull { it.first.containsMatchIn(label) }?.let { (_, h) ->
                val ductalOrLobular = h == "DUCTAL" || h == "LOBULAR"
                val v = if (primary == "BREAST") (if (ductalOrLobular) h else "OTHER_BREAST") else (if (ductalOrLobular) "OTHER_LUNG" else h)
                out += Candidate("histology", V.text(v), FactMethod.DETERMINISTIC, src(DocumentKind.DIAGNOSIS, c, label, time))
            }
            for (st in c.a("stage")) {
                val text = textOf(st.obj().o("summary"))
                val m = STAGE.find(text) ?: continue
                val stage = stageValue(m.groupValues[1])
                if (stage in setOf("I", "II", "IIIA", "IIIB", "IIIC", "IV")) {
                    out += Candidate("stage", V.text(stage), FactMethod.DETERMINISTIC, src(DocumentKind.DIAGNOSIS, c, text, time))
                    if (stage == "IV" && time != null) stageIvOnset = time
                }
            }
            continue
        }
        val site = metSiteOf(c)
        if (site != null) {
            metSites += Met(site, c, label, time)
            if (time != null && (metOnset == null || time < metOnset)) metOnset = time
            continue
        }
        if (!isActive(c)) continue
        val icd = codesOf(c.o("code"), ICD10)
        COMORBID.firstOrNull { (code, text, _) -> icd.any { code.containsMatchIn(it) } || text.containsMatchIn(label) }
            ?.let { comorbid += Co(it.third, c, label) }
    }
    if (metSites.isNotEmpty()) {
        val first = metSites.first()
        // A problem list is rarely a complete staging inventory: the patient confirms completeness.
        out += Candidate(
            "metastatic_sites", V.set(metSites.map { it.site }.distinct()), FactMethod.DETERMINISTIC,
            src(DocumentKind.DIAGNOSIS, first.c, metSites.joinToString("; ") { it.quote }, first.d), complete = false,
        )
    }
    if (comorbid.isNotEmpty()) {
        out += Candidate(
            "conditions", V.set(comorbid.map { it.value }.distinct()), FactMethod.DETERMINISTIC,
            src(DocumentKind.DIAGNOSIS, comorbid.first().c, comorbid.joinToString("; ") { it.quote }), complete = false,
        )
    }
    return ConditionFacts(out, metOnset ?: stageIvOnset)
}

// ---------- Observations ----------

private class LabRule(val id: String, val loinc: List<String>, val name: Regex, val convert: ((Double, String, Double?) -> Double?)? = null)

private fun round2(v: Double) = Math.round(v * 100) / 100.0
private val xUln: (Double, String, Double?) -> Double? = { v, _, high -> if (high != null && high > 0) round2(v / high) else null }

private fun per10e9(v: Double, unit: String): Double {
    val u = unit.replace(Regex("\\s"), "").lowercase()
    if (Regex("^(10\\*3|10\\^3|k|thou)/(ul|mm3|µl)$").matches(u) || Regex("^10\\^?9/l$").matches(u) || u == "10*9/l") return v
    if (Regex("^(cells)?/(ul|mm3|µl)$").matches(u)) return round2(v / 1000)
    return v
}

private fun gPerDl(v: Double, unit: String) = if (ci("g/l$").containsMatchIn(unit) && !ci("dl").containsMatchIn(unit)) v / 10 else v

private val LABS = listOf(
    LabRule("ecog", listOf("89247-1", "89262-0"), ci("""\becog\b|performance status""")),
    LabRule("lvef_percent", listOf("10230-1", "18043-0", "8806-2"), ci("""ejection fraction|\blvef\b""")),
    LabRule("anc", listOf("751-8", "26499-4", "753-4"), ci("""absolute neutrophil|\banc\b""")) { v, u, _ -> per10e9(v, u) },
    LabRule("platelets", listOf("777-3", "26515-7"), ci("platelet")) { v, u, _ -> Math.round(per10e9(v, u)).toDouble() },
    LabRule("hemoglobin", listOf("718-7"), ci("hemoglobin|haemoglobin")) { v, u, _ -> gPerDl(v, u) },
    LabRule("creatinine_clearance", listOf("2164-2", "33558-8"), ci("creatinine clearance")),
    LabRule("estimated_gfr", listOf("33914-3", "62238-1", "98979-8", "48642-3", "48643-1"), ci("""\begfr\b|glomerular filtration""")),
    LabRule("bilirubin_x_uln", listOf("1975-2"), ci("total bilirubin|bilirubin,? total"), xUln),
    LabRule("ast_x_uln", listOf("1920-8"), ci("""\bast\b|aspartate aminotransferase"""), xUln),
    LabRule("alt_x_uln", listOf("1742-6"), ci("""\balt\b|alanine aminotransferase"""), xUln),
    LabRule("pdl1_tps_percent", listOf("85147-7", "83052-1"), ci("pd-?l1.*(tps|tumou?r proportion)")),
)

/** A JS-style rendering of a number: 1 not 1.0. */
private fun jsNum(v: Double): String = if (v % 1.0 == 0.0 && kotlin.math.abs(v) < 1e15) v.toLong().toString() else v.toString()

private data class Numeric(val v: Double, val unit: String, val text: String)

private fun numericValue(o: JsonObject): Numeric? {
    val q = o.o("valueQuantity")
    q.n("value")?.let { v ->
        val unit = q.s("unit") ?: q.s("code") ?: ""
        return Numeric(v, unit, "${jsNum(v)}${if (unit.isNotEmpty()) " $unit" else ""}")
    }
    o.n("valueInteger")?.let { return Numeric(it, "", jsNum(it)) }
    val s = o.s("valueString") ?: textOf(o.o("valueCodeableConcept"))
    val m = Regex("""(-?\d+(?:\.\d+)?)""").find(s) ?: return null
    return Numeric(m.groupValues[1].toDouble(), "", s)
}

private fun mapObservation(o: JsonObject): List<Candidate> {
    val status = o.s("status")
    if (status == "entered-in-error" || status == "cancelled") return emptyList()
    val name = textOf(o.o("code"))
    val loinc = codesOf(o.o("code"), LOINC)
    val time = date10(o.s("effectiveDateTime")) ?: date10(o.o("effectivePeriod").s("start")) ?: date10(o.s("issued"))
    val rule = LABS.firstOrNull { r -> r.loinc.any { it in loinc } } ?: if (loinc.isEmpty()) LABS.firstOrNull { it.name.containsMatchIn(name) } else null
    if (rule != null) {
        val num = numericValue(o) ?: return emptyList()
        val high = o.a("referenceRange").firstOrNull().obj().o("high").n("value")
        val value = rule.convert?.invoke(num.v, num.unit, high) ?: if (rule.convert == null) num.v else null
        if (value == null || !value.isFinite()) return emptyList()
        val v = if (rule.id == "ecog" || rule.id == "pdl1_tps_percent") Math.round(value).toDouble() else value
        return listOf(Candidate(rule.id, V.num(v), FactMethod.DETERMINISTIC, src(DocumentKind.LAB_RESULT, o, "$name: ${num.text}", time), observedAt = time))
    }
    // Biomarker results recorded as text ("HER2 IHC: 1+"): read with the Pathology Lens rules.
    val valueText = o.s("valueString") ?: textOf(o.o("valueCodeableConcept"))
    if (valueText.isEmpty()) return emptyList()
    return readNote(NoteDoc("$name: $valueText", DocumentKind.LAB_RESULT, title = name.ifEmpty { null }, date = time, ref = ref(o)))
}

// ---------- Medications ----------

private fun courseOf(r: JsonObject, drugs: DrugTable): MedicationCourse? {
    val status = r.s("status")
    if (status == "entered-in-error" || status == "cancelled" || status == "not-taken") return null
    val cc = r.o("medicationCodeableConcept")
    val label = textOf(cc).ifEmpty { r.o("medicationReference").s("display") ?: "" }
    val drug = drugs.find(label, codesOf(cc, RXNORM).firstOrNull()) ?: return null
    val (start, end) = when (r.type()) {
        "MedicationStatement" ->
            (date10(r.o("effectivePeriod").s("start")) ?: date10(r.s("effectiveDateTime")) ?: date10(r.s("dateAsserted"))) to
                date10(r.o("effectivePeriod").s("end"))
        "MedicationRequest" -> {
            val vp = r.o("dispenseRequest").o("validityPeriod")
            (date10(vp.s("start")) ?: date10(r.s("authoredOn"))) to date10(vp.s("end"))
        }
        else ->
            (date10(r.o("effectivePeriod").s("start")) ?: date10(r.s("effectiveDateTime"))) to
                (date10(r.o("effectivePeriod").s("end")) ?: date10(r.s("effectiveDateTime")))
    }
    if (start == null) return null
    return MedicationCourse(drug, label, start, end, status == "active", ref(r))
}

/** Administrations of the same drug collapse into one course from first to last dose. */
private fun collapse(courses: List<MedicationCourse>): List<MedicationCourse> {
    val byDrug = LinkedHashMap<String, MutableList<MedicationCourse>>()
    for (c in courses) byDrug.getOrPut(c.drug.name) { ArrayList() } += c
    val out = ArrayList<MedicationCourse>()
    for (cs in byDrug.values) {
        var cur: MedicationCourse? = null
        for (c in cs.sortedBy { it.start }) {
            val curEnd = cur?.end ?: cur?.start
            // A gap of more than 90 days is a new course (a rechallenge is a new regimen).
            if (cur != null && curEnd != null && day(c.start) - day(curEnd) <= 90) {
                val ends = listOf(cur.end ?: cur.start, c.end ?: c.start).sorted()
                cur = cur.copy(end = ends[1], active = cur.active || c.active)
            } else {
                cur?.let { out += it }
                cur = c
            }
        }
        cur?.let { out += it }
    }
    return out
}

// ---------- Procedures and allergies ----------

private val RADIATION = ci("""radiation|radiotherapy|\bsbrt\b|\bsrs\b|stereotactic|irradiation|gamma knife""")

private fun mapProcedures(procs: List<JsonObject>): List<Candidate> {
    val latest = procs
        .filter { it.s("status") != "entered-in-error" && it.s("status") != "not-done" }
        .filter { "108290001" in codesOf(it.o("code"), SNOMED) || RADIATION.containsMatchIn(textOf(it.o("code"))) }
        .map { it to (date10(it.o("performedPeriod").s("end")) ?: date10(it.s("performedDateTime")) ?: date10(it.o("performedPeriod").s("start"))) }
        .sortedByDescending { it.second ?: "" }
        .firstOrNull() ?: return emptyList()
    val (p, d) = latest
    val quote = textOf(p.o("code"))
    val out = mutableListOf(Candidate("prior_radiation", V.bool(true), FactMethod.DETERMINISTIC, src(DocumentKind.PROCEDURE, p, quote, d)))
    if (d != null) out += Candidate("last_radiation_date", V.text(d), FactMethod.DETERMINISTIC, src(DocumentKind.PROCEDURE, p, quote, d))
    return out
}

private fun mapAllergies(list: List<JsonObject>, drugs: DrugTable): List<Candidate> {
    val members = LinkedHashSet<String>()
    val quotes = ArrayList<String>()
    var first: JsonObject? = null
    for (a in list) {
        val v = a.o("verificationStatus").a("coding").firstOrNull().obj().s("code")
        if (v == "refuted" || v == "entered-in-error") continue
        val t = textOf(a.o("code"))
        if (t.isEmpty()) continue
        val drug = drugs.find(t)
        members += when {
            ci("contrast|iodin|gadolin").containsMatchIn(t) -> "CONTRAST_MEDIA"
            drug?.classes?.contains("PLATINUM") == true -> "PLATINUM"
            drug?.classes?.contains("TAXANE") == true -> "TAXANE"
            ci("""mab\b""").containsMatchIn(t) || ci("monoclonal").containsMatchIn(t) -> "MONOCLONAL_ANTIBODY"
            else -> "OTHER"
        }
        quotes += t
        if (first == null) first = a
    }
    val f = first ?: return emptyList()
    return listOf(Candidate("allergies", V.set(members), FactMethod.DETERMINISTIC, src(DocumentKind.ALLERGY, f, quotes.joinToString("; ")), complete = false))
}

// ---------- Documents ----------

private fun decodeBase64(data: String): String? =
    try { String(Base64.getMimeDecoder().decode(data), Charsets.UTF_8) } catch (_: IllegalArgumentException) { null }

private fun kindOf(title: String, codes: List<String>): DocumentKind = when {
    codes.any { it in setOf("11526-1", "60567-5", "22637-3", "33717-0") } || ci("patholog|biopsy|surgical specimen|immunohisto").containsMatchIn(title) -> DocumentKind.PATHOLOGY_REPORT
    codes.any { it in setOf("18748-4", "24627-2", "24590-2") } || ci("""\b(ct|mri|pet|x-ray|imaging|radiology|scan|echocardiogra)""").containsMatchIn(title) -> DocumentKind.IMAGING_REPORT
    else -> DocumentKind.CLINICAL_NOTE
}

private fun noteFromAttachments(r: JsonObject, attachments: List<JsonObject?>, title: String, time: String?, codes: List<String>): List<NoteDoc> =
    attachments.mapNotNull { a ->
        val data = a.s("data") ?: return@mapNotNull null
        val ct = a.s("contentType")
        if (ct != null && !ci("^text/|json|xml").containsMatchIn(ct)) return@mapNotNull null
        val raw = decodeBase64(data) ?: return@mapNotNull null
        val text = if (ci("html|xml").containsMatchIn(ct ?: "")) raw.replace(Regex("<[^>]+>"), " ").replace(Regex("[ \\t]+"), " ") else raw
        NoteDoc(text, kindOf(title, codes), title.ifEmpty { null }, time, ref(r))
    }

private fun documentNotes(r: JsonObject): List<NoteDoc> {
    if (r.type() == "DocumentReference") {
        if (r.s("status") == "entered-in-error") return emptyList()
        val title = textOf(r.o("type")).ifEmpty { r.s("description") ?: "" }
        val time = date10(r.s("date")) ?: date10(r.o("context").o("period").s("start"))
        return noteFromAttachments(r, r.a("content").map { it.obj().o("attachment") }, title, time, codesOf(r.o("type"), LOINC))
    }
    val status = r.s("status")
    if (status == "entered-in-error" || status == "cancelled") return emptyList()
    val title = textOf(r.o("code"))
    val time = date10(r.s("effectiveDateTime")) ?: date10(r.s("issued"))
    val codes = codesOf(r.o("code"), LOINC)
    val notes = noteFromAttachments(r, r.a("presentedForm").map { it.obj() }, title, time, codes).toMutableList()
    r.s("conclusion")?.let { notes += NoteDoc(it, kindOf(title, codes), title.ifEmpty { null }, time, ref(r)) }
    return notes
}

// ---------- Entry points ----------

/** Accepts a Bundle, a single resource, or an array of resources. */
fun resourcesOf(json: JsonElement): List<JsonObject> {
    if (json is JsonArray) return json.mapNotNull { it.obj()?.takeIf { o -> o["resourceType"] is JsonPrimitive } }
    val o = json.obj()?.takeIf { it["resourceType"] is JsonPrimitive } ?: throw FhirInputError("NOT_FHIR")
    if (o.type() == "Bundle") return o.a("entry").mapNotNull { it.obj().o("resource")?.takeIf { r -> r["resourceType"] is JsonPrimitive } }
    return listOf(o)
}

fun parseFhirText(text: String): List<JsonObject> {
    val json = try {
        Json.parseToJsonElement(text)
    } catch (_: Exception) {
        // NDJSON (one resource per line), as bulk exports and some portals deliver.
        try {
            JsonArray(text.lines().map { it.trim() }.filter { it.isNotEmpty() }.map { Json.parseToJsonElement(it) })
        } catch (_: Exception) {
            throw FhirInputError("NOT_JSON")
        }
    }
    val resources = resourcesOf(json)
    if (resources.isEmpty()) throw FhirInputError("EMPTY")
    return resources
}

/** Maps the patient's resources to fact candidates. `now` is the device's date (for age). */
fun mapFhir(resources: List<JsonObject>, now: String, drugs: DrugTable): FhirImport {
    val counts = resources.groupingBy { it.type() }.eachCount()
    fun of(t: String) = resources.filter { it.type() == t }
    val candidates = ArrayList<Candidate>()
    of("Patient").firstOrNull()?.let { candidates += mapPatient(it, now) }
    val cond = mapConditions(of("Condition"))
    candidates += cond.candidates
    for (o in of("Observation")) candidates += mapObservation(o)
    candidates += mapProcedures(of("Procedure"))
    candidates += mapAllergies(of("AllergyIntolerance"), drugs)
    val courses = collapse((of("MedicationStatement") + of("MedicationRequest") + of("MedicationAdministration")).mapNotNull { courseOf(it, drugs) })
    val timeline = reconstruct(courses, cond.metastaticSince)
    candidates += timelineCandidates(timeline, now)
    val notes = (of("DocumentReference") + of("DiagnosticReport")).flatMap(::documentNotes)
    for (n in notes) candidates += readNote(n)
    return FhirImport(candidates, notes, timeline, counts)
}
