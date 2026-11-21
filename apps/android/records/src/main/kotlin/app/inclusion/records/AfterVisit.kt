// After-Visit Summary reader (mirror apps/web/src/records/afterVisit.ts; Visit Loop). The summary is
// read on the device only, in three fact groups: answers to open unknowns, new or planned medicines
// (classes from the shared RxNorm table) and planned procedures with the next visit. The rules run
// first; the model only adds what they missed. Every value carries a verbatim, checked quote, and
// nothing is saved before the patient confirms it. Checked by packages/conformance/visits.
package app.inclusion.records

import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.time.LocalDate

enum class MedStatus { PLANNED, NEW, CURRENT, STOPPED }

val PROCEDURE_KINDS = listOf("ECHO", "CT", "MRI", "PET", "BONE_SCAN", "BIOPSY", "SURGERY", "RADIATION", "BLOOD_TEST", "OTHER")

data class AvsAnswer(val candidate: Candidate, val open: Boolean, val checked: Boolean)
data class AvsMedication(
    val drug: String,
    val therapyClass: String,
    val status: MedStatus,
    val quote: String,
    val fromModel: Boolean,
    val checked: Boolean,
    val startOn: String? = null,
)
data class AvsProcedure(val kind: String, val quote: String, val fromModel: Boolean, val checked: Boolean)
data class AvsNextVisit(val date: String, val quote: String, val fromModel: Boolean, val checked: Boolean)

data class AvsReading(
    val answers: List<AvsAnswer> = emptyList(),
    val medications: List<AvsMedication> = emptyList(),
    val procedures: List<AvsProcedure> = emptyList(),
    val nextVisit: AvsNextVisit? = null,
) {
    val isEmpty: Boolean get() = answers.isEmpty() && medications.isEmpty() && procedures.isEmpty() && nextVisit == null
    val size: Int get() = answers.size + medications.size + procedures.size + (if (nextVisit != null) 1 else 0)
}

const val MAX_AVS_CHARS = 8000

private fun squash(s: String) = s.replace(Regex("\\s+"), " ").trim().lowercase()

private fun unfence(text: String): String {
    val t = text.trim()
    return Regex("""^```(?:json)?\s*\n?([\s\S]*?)\n?```$""").find(t)?.groupValues?.get(1)?.trim() ?: t
}

private fun isIsoDate(s: String): Boolean =
    Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(s) && runCatching { LocalDate.parse(s) }.isSuccess

/** "2026-10-28", "2026-10" (→ the 1st) or "12/3/2026" (US order) → an ISO date, or null. */
fun parseLooseDate(s: String): String? {
    Regex("\\b(\\d{4})-(\\d{2})-(\\d{2})\\b").find(s)?.let { m ->
        val iso = "${m.groupValues[1]}-${m.groupValues[2]}-${m.groupValues[3]}"
        return if (isIsoDate(iso)) iso else null
    }
    Regex("\\b(\\d{1,2})/(\\d{1,2})/(\\d{4})\\b").find(s)?.let { m ->
        val iso = "${m.groupValues[3]}-${m.groupValues[1].padStart(2, '0')}-${m.groupValues[2].padStart(2, '0')}"
        return if (isIsoDate(iso)) iso else null
    }
    Regex("\\b(\\d{4})-(\\d{2})\\b").find(s)?.let { m ->
        val iso = "${m.groupValues[1]}-${m.groupValues[2]}-01"
        return if (isIsoDate(iso)) iso else null
    }
    return null
}

private fun clauses(text: String): List<String> =
    text.split(Regex("\\n|;|\\.(?=\\s|$)")).map { it.trim() }.filter { it.isNotEmpty() }

private val STOP_WORDS = Regex("\\b(?:stop|stopped|stopping|discontinue[sd]?|discontinuing|hold|held)\\b", RegexOption.IGNORE_CASE)
private val NEW_WORDS = Regex("\\b(?:started|began|initiated|prescribed)\\b", RegexOption.IGNORE_CASE)
private val PLAN_WORDS = Regex(
    "\\b(?:plan|planned|planning|start|starting|will start|to start|begin|beginning|initiate|switch(?:ing)? to|recommend(?:ed)?)\\b",
    RegexOption.IGNORE_CASE,
)

fun medStatus(clause: String): MedStatus = when {
    STOP_WORDS.containsMatchIn(clause) -> MedStatus.STOPPED
    NEW_WORDS.containsMatchIn(clause) -> MedStatus.NEW
    PLAN_WORDS.containsMatchIn(clause) -> MedStatus.PLANNED
    else -> MedStatus.CURRENT
}

private fun namesIn(d: DrugEntry, clause: String): List<String> =
    (listOf(d.name) + d.aliases).filter { Regex("(^|[^a-z0-9])${Regex.escape(it)}([^a-z0-9]|$)").containsMatchIn(clause.lowercase()) }

private fun drugsIn(clause: String, drugs: DrugTable): List<DrugEntry> {
    val out = ArrayList<DrugEntry>()
    var rest = clause.lowercase()
    repeat(3) {
        val d = drugs.find(rest) ?: return out
        if (d in out) return out
        out += d
        for (n in namesIn(d, rest)) rest = rest.split(n).joinToString(" ")
    }
    return out
}

private val PROCEDURE_PATTERNS: List<Pair<String, Regex>> = listOf(
    "ECHO" to Regex("\\b(?:echo(?:cardiogram)?|MUGA)\\b", RegexOption.IGNORE_CASE),
    "PET" to Regex("\\bPET\\b"),
    "BONE_SCAN" to Regex("\\bbone scan\\b", RegexOption.IGNORE_CASE),
    "MRI" to Regex("\\bMRI\\b"),
    "CT" to Regex("\\bCT\\b|\\bCAT scan\\b"),
    "BIOPSY" to Regex("\\bbiops(?:y|ies)\\b", RegexOption.IGNORE_CASE),
    "SURGERY" to Regex("\\b(?:surgery|resection|mastectomy|lumpectomy|port placement)\\b", RegexOption.IGNORE_CASE),
    "RADIATION" to Regex("\\b(?:radiation|radiotherapy|SBRT|SRS)\\b", RegexOption.IGNORE_CASE),
    "BLOOD_TEST" to Regex("\\b(?:blood (?:test|work|draw)|labs|CBC)\\b", RegexOption.IGNORE_CASE),
)
private val PROC_PLAN = Regex("\\b(?:plan(?:ned)?|schedul\\w*|order(?:ed)?|repeat|due|will|book\\w*|refer\\w*|before)\\b", RegexOption.IGNORE_CASE)
private val NEXT_VISIT = Regex("\\b(?:next (?:visit|appointment)|follow[- ]?up|return (?:visit|to clinic)|see you)\\b", RegexOption.IGNORE_CASE)

private fun sortAnswers(a: List<AvsAnswer>): List<AvsAnswer> =
    a.sortedWith(compareBy<AvsAnswer>({ if (it.open) 0 else 1 }, { factDef(it.candidate.id)?.n ?: 0 }))

/** The rules' reading of one summary (deterministic; packages/conformance/visits/after-visit-rules.json). */
fun readAvsRules(
    text: String,
    document: DocumentKind,
    title: String,
    date: String,
    openFacts: List<String>,
    drugs: DrugTable,
): AvsReading {
    val t = text.take(MAX_AVS_CHARS)
    val lines = t.split("\n")
    val answers = readNote(NoteDoc(t, document, title, date)).map { c ->
        val q = c.source.quote
        val line = lines.firstOrNull { q != null && it.contains(q) }
        val dated = line?.let { parseLooseDate(it.replace(q ?: "", "")) }
        val candidate = if (dated != null && factDef(c.id)?.maxAgeMonths != null && dated <= date) c.copy(observedAt = dated) else c
        AvsAnswer(candidate, c.id in openFacts, true)
    }
    val medications = ArrayList<AvsMedication>()
    val procedures = ArrayList<AvsProcedure>()
    var nextVisit: AvsNextVisit? = null
    for (clause in clauses(t)) {
        for (d in drugsIn(clause, drugs)) {
            if (medications.any { it.drug == d.name }) continue
            val startOn = parseLooseDate(clause)?.takeIf { it >= date }
            medications += AvsMedication(d.name, d.primaryClass(), medStatus(clause), clause, fromModel = false, checked = true, startOn = startOn)
        }
        if (nextVisit == null && NEXT_VISIT.containsMatchIn(clause)) {
            val d = parseLooseDate(clause)
            if (d != null && d >= date) nextVisit = AvsNextVisit(d, clause, fromModel = false, checked = true)
            continue
        }
        if (PROC_PLAN.containsMatchIn(clause) && drugsIn(clause, drugs).isEmpty()) {
            val kind = PROCEDURE_PATTERNS.firstOrNull { it.second.containsMatchIn(clause) }?.first
            if (kind != null && procedures.none { it.quote == clause }) procedures += AvsProcedure(kind, clause, fromModel = false, checked = true)
        }
    }
    return AvsReading(sortAnswers(answers), medications, procedures, nextVisit)
}

// ---------- the on-device model ----------

/** Facts the model may answer: the open unknowns it can state as a value, then the Lens facts. */
fun answerableFacts(openFacts: List<String>): List<String> {
    fun ok(id: String) = factDef(id)?.kind.let { it == FactKind.ENUM || it == FactKind.NUMBER || it == FactKind.INTEGER }
    return (openFacts.filter(::ok) + LENS_FACTS).distinct()
}

private fun allowed(facts: List<String>): String = facts.joinToString("\n") { id ->
    val d = factDef(id) ?: return@joinToString id
    if (d.kind == FactKind.ENUM) "$id: one of ${d.domain.joinToString(", ")}" else "$id: a number${d.unit?.let { " in $it" } ?: ""}"
}

/** The prompt. The summary's text (or the photo) is the only private input. */
fun avsPrompt(openFacts: List<String>, text: String?): String = (
    listOf(
        if (text == null) "This is a photo of an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess."
        else "You read an After-Visit Summary from a cancer clinic. Copy what it states. Do not guess.",
        "For every item copy the exact words that state it into \"quote\".",
        "\"answers\": test results or facts it states, only from the list below.",
        "\"medications\": every medicine it names, with status PLANNED (to start), NEW (started today), CURRENT or STOPPED.",
        "\"procedures\": tests or procedures it plans, kind one of ${PROCEDURE_KINDS.joinToString(", ")}.",
        "\"nextVisit\": the next visit date as YYYY-MM-DD, only if it states one.",
        "",
        "ALLOWED FACTS AND VALUES",
        allowed(answerableFacts(openFacts)),
    ) + (if (text == null) emptyList() else listOf("", "SUMMARY", text.take(MAX_AVS_CHARS))) +
        listOf("", "Return JSON: {\"answers\":[],\"medications\":[],\"procedures\":[]}.")
    ).joinToString("\n")

private fun JsonObject.s(k: String) = (this[k] as? JsonPrimitive)?.takeIf { it.isString }?.content
private fun list(o: JsonObject, k: String) = (o[k] as? JsonArray).orEmpty().take(40).mapNotNull { it as? JsonObject }

/**
 * Validates the model's reply: closed lists and fact domains, a medicine the RxNorm table knows and
 * that its quote itself names, a number written in its quote, and a verbatim quote when there is
 * text to check it against ([text] null: a photo without detected words, so every item is unchecked).
 */
fun validateAvs(reply: String, text: String?, document: DocumentKind, title: String, date: String, openFacts: List<String>, drugs: DrugTable): AvsReading {
    val payload = runCatching { Json.parseToJsonElement(unfence(reply)) }.getOrNull() as? JsonObject ?: return AvsReading()
    val hay = text?.let(::squash)
    val facts = answerableFacts(openFacts)
    fun quoteOf(q: String?): String? {
        val t = q?.trim()?.take(300) ?: return null
        if (t.isEmpty()) return null
        return if (hay == null || hay.contains(squash(t))) t else null
    }
    val checked = hay != null
    val answers = list(payload, "answers").mapNotNull { o ->
        val id = o.s("id")?.takeIf { it in facts } ?: return@mapNotNull null
        val v = coerce(id, o["value"] as? JsonPrimitive) ?: return@mapNotNull null
        val q = quoteOf(o.s("quote")) ?: return@mapNotNull null
        if (v is RawValue.Num) {
            val n = v.value
            val w = if (n % 1.0 == 0.0) n.toLong().toString() else n.toString()
            if (!Regex("(^|[^\\d.])${Regex.escape(w)}([^\\d]|$)").containsMatchIn(q)) return@mapNotNull null
        }
        val written = (v as? RawValue.Num)?.value?.let { if (it % 1.0 == 0.0) it.toLong().toString() else it.toString() }
        val dated = parseLooseDate(if (written != null) q.replace(written, "") else q)
        val observedAt = if (factDef(id)?.maxAgeMonths != null) (dated?.takeIf { it <= date } ?: date) else null
        AvsAnswer(Candidate(id, v, FactMethod.DEVICE_MODEL, FactSource(document, title = title, date = date, quote = q), observedAt = observedAt), id in openFacts, checked)
    }
    val medications = list(payload, "medications").mapNotNull { o ->
        val q = quoteOf(o.s("quote")) ?: return@mapNotNull null
        val d = drugs.find(o.s("name") ?: return@mapNotNull null) ?: return@mapNotNull null
        if (drugs.find(q) != d) return@mapNotNull null
        val st = o.s("status")?.let { s -> MedStatus.entries.firstOrNull { it.name == s } } ?: medStatus(q)
        AvsMedication(d.name, d.primaryClass(), st, q, fromModel = true, checked = checked, startOn = parseLooseDate(q)?.takeIf { it >= date })
    }
    val procedures = list(payload, "procedures").mapNotNull { o ->
        val q = quoteOf(o.s("quote")) ?: return@mapNotNull null
        val kind = o.s("kind")?.takeIf { it in PROCEDURE_KINDS } ?: return@mapNotNull null
        AvsProcedure(kind, q, fromModel = true, checked = checked)
    }
    val nv = payload["nextVisit"] as? JsonObject
    val next = nv?.s("date")?.takeIf { isIsoDate(it) && it >= date }?.let { d -> quoteOf(nv.s("quote"))?.let { AvsNextVisit(d, it, true, checked) } }
    return AvsReading(sortAnswers(answers), medications, procedures, next)
}

/** The rules' reading, plus whatever the model found that the rules did not. */
fun mergeReadings(rules: AvsReading, model: AvsReading): AvsReading {
    val facts = rules.answers.map { it.candidate.id }.toSet()
    val drugs = rules.medications.map { it.drug }.toSet()
    val kinds = rules.procedures.map { it.kind }.toSet()
    return AvsReading(
        sortAnswers(rules.answers + model.answers.filter { it.candidate.id !in facts }),
        rules.medications + model.medications.filter { it.drug !in drugs },
        rules.procedures + model.procedures.filter { it.kind !in kinds },
        rules.nextVisit ?: model.nextVisit,
    )
}

/** The demo's synthetic summaries (mirror apps/web/src/records/afterVisitSamples.ts; checked by the tests). */
object SampleAfterVisits {
    const val TITLE = "After-Visit Summary (synthetic)"
    val TEXTS: Map<String, String> = mapOf(
        "rosa" to listOf(
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Rosa (synthetic) · Breast oncology clinic (synthetic)",
            "Results reviewed today:",
            "Echo 2026-10: LVEF 58%.",
            "Platelets and blood counts were reviewed and are stable.",
            "Plan: start capecitabine 1000 mg/m2 twice daily, days 1-14 every 21 days.",
            "Plan: repeat CT chest, abdomen and pelvis in 9 weeks.",
            "Next visit: 2026-12-15 with blood work before.",
        ).joinToString("\n"),
        "daniel" to listOf(
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Daniel (synthetic) · Thoracic oncology clinic (synthetic)",
            "ECOG performance status: 1.",
            "Continue osimertinib 80 mg daily.",
            "Plan: repeat MRI brain in 3 months.",
            "Next visit: 2027-01-12.",
        ).joinToString("\n"),
        "mei" to listOf(
            "AFTER-VISIT SUMMARY (synthetic)",
            "Patient: Mei (synthetic) · Oncology clinic (synthetic)",
            "Plan: start carboplatin and pemetrexed.",
            "Next visit: 2026-12-08.",
        ).joinToString("\n"),
    )
    const val VISIT_CLINICIAN = "Dr. Patel (synthetic)"
    const val VISIT_PLACE = "Oncology clinic (synthetic)"
    const val VISIT_TIME = "10:30"
}
