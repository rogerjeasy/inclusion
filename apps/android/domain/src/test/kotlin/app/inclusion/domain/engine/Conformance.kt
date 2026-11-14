// The Kotlin conformance runner (OPS-04), mirroring apps/web/src/test/conformance.ts: loads the
// shared conformance-1 vectors and fixtures, runs one vector through the engine, and returns
// every observable output keyed like the vector's `expect` section.
package app.inclusion.domain.engine

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File

object ConformanceFiles {
    /** packages/conformance, found by walking up from Gradle's test working directory. */
    val root: File by lazy {
        var dir: File? = File(System.getProperty("user.dir")).absoluteFile
        while (dir != null) {
            val candidate = File(dir, "packages/conformance")
            if (File(candidate, "vectors").isDirectory) return@lazy candidate
            dir = dir.parentFile
        }
        error("packages/conformance not found above ${System.getProperty("user.dir")}")
    }

    private fun read(file: File): JsonElement = Json.parseToJsonElement(file.readText())

    fun vectors(): List<JsonObject> =
        File(root, "vectors").listFiles { f -> f.name.endsWith(".json") }.orEmpty()
            .sortedBy { it.name }
            .map { read(it).jsonObject }

    fun fixture(name: String): CriteriaProgram = Decode.program(read(File(root, "fixtures/$name")).jsonObject)

    fun fixtureNames(): List<String> =
        File(root, "fixtures").listFiles { f -> f.name.endsWith(".json") }.orEmpty().map { it.name }.sorted()

    fun personaFacts(name: String): JsonObject = read(File(root, "fixtures/personas/$name.json")).jsonObject.getValue("facts").jsonObject
}

/** JSON → engine types. Lenient where the engine is (predicates, fact values), strict elsewhere. */
object Decode {
    fun raw(e: JsonElement): RawValue =
        when (e) {
            is JsonNull -> RawValue.Null
            is JsonPrimitive -> when {
                e.isString -> RawValue.Text(e.content)
                e.booleanOrNull != null -> RawValue.Bool(e.content == "true")
                else -> RawValue.Num(e.content.toDouble())
            }
            is JsonArray -> RawValue.Items(e.map(::raw))
            is JsonObject -> RawValue.Fields(e.mapValues { raw(it.value) })
        }

    private fun JsonObject.str(key: String): String? = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

    private fun JsonObject.req(key: String): String = str(key) ?: error("missing string $key")

    private fun JsonObject.isTrue(key: String): Boolean = (this[key] as? JsonPrimitive)?.let { !it.isString && it.content == "true" } == true

    private fun JsonObject.isFalse(key: String): Boolean = (this[key] as? JsonPrimitive)?.let { !it.isString && it.content == "false" } == true

    private fun JsonObject.strings(key: String): List<String> = this[key]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty()

    /** A facts map. JSON null entries are removed; a non-object entry is treated as absent. */
    fun facts(o: JsonObject): Facts =
        o.entries.mapNotNull { (id, e) ->
            val f = e as? JsonObject ?: return@mapNotNull null
            id to FactInput(
                value = f["value"]?.let(::raw) ?: RawValue.Null,
                observedAt = f.str("observedAt"),
                complete = f.isTrue("complete"),
                qualifier = f.str("qualifier"),
            )
        }.toMap()

    fun predicate(o: JsonObject): Predicate =
        Predicate(
            op = o.str("op") ?: "",
            fact = o.str("fact"),
            value = o["value"]?.let(::raw) ?: RawValue.Null,
            args = (o["args"] as? JsonArray)?.map { predicate(it.jsonObject) },
        )

    fun program(o: JsonObject): CriteriaProgram =
        CriteriaProgram(
            nctId = o.req("nctId"),
            schemaVersion = o.req("schemaVersion"),
            programVersion = o.req("programVersion"),
            compilerVersion = o.req("compilerVersion"),
            sourceHash = o.req("sourceHash"),
            scope = o.strings("scope"),
            phase = o.strings("phase").map(Phase::valueOf),
            startDate = o.str("startDate"),
            lastUpdated = o.str("lastUpdated"),
            title = o.req("title"),
            plainSummary = o.req("plainSummary"),
            sites = o.getValue("sites").jsonArray.map { site(it.jsonObject) },
            hard = o.getValue("hard").jsonArray.map { h ->
                val c = h.jsonObject
                HardCriterion(
                    id = c.req("id"),
                    kind = CriterionKind.valueOf(c.req("kind")),
                    key = !c.isFalse("key"),
                    span = c.req("span"),
                    rescreened = c.isTrue("rescreened"),
                    predicate = predicate(c),
                )
            },
            soft = o.getValue("soft").jsonArray.map { s ->
                val q = s.jsonObject
                SoftQuestion(
                    id = q.req("id"),
                    kind = CriterionKind.valueOf(q.req("kind")),
                    key = !q.isFalse("key"),
                    span = q.req("span"),
                    question = q.req("question"),
                    plainQuestion = q.req("plainQuestion"),
                    facts = q.strings("facts"),
                    qhash = q.req("qhash"),
                )
            },
            burden = o["burden"]?.jsonArray?.map {
                val b = it.jsonObject
                BurdenItem(b.req("item"), b.req("value"), b.req("span"))
            }.orEmpty(),
            diff = (o["diff"] as? JsonObject)?.let { ProgramDiff(it.getValue("fromVersion").jsonPrimitive.int, it.strings("changed")) },
            review = o.getValue("review").jsonObject.let {
                ProgramReview(it.req("status"), (it["doubleCompileAgreement"] as? JsonPrimitive)?.double)
            },
        )

    private fun site(o: JsonObject): Site =
        Site(
            facility = o.req("facility"),
            city = o.req("city"),
            state = o.str("state"),
            zip = o.str("zip"),
            country = o.req("country"),
            lat = o.getValue("lat").jsonPrimitive.double,
            lon = o.getValue("lon").jsonPrimitive.double,
            status = SiteStatus.valueOf(o.req("status")),
            contact = (o["contact"] as? JsonObject)?.let { SiteContact(it.str("name"), it.str("phone"), it.str("email")) },
        )

    fun profile(e: JsonElement?): LocationProfile? =
        (e as? JsonObject)?.let {
            LocationProfile(it.getValue("lat").jsonPrimitive.double, it.getValue("lon").jsonPrimitive.double, it.getValue("radiusKm").jsonPrimitive.double)
        }

    fun reply(o: JsonObject): JudgeReply =
        when (o.req("kind")) {
            "TEXT" -> JudgeReply.Text(o.req("text"))
            "TOOL" -> JudgeReply.Tool(o.getValue("args"))
            "ERROR" -> JudgeReply.Error(JudgeError.valueOf(o.req("error")))
            else -> error("unknown reply kind")
        }
}

// ---------- Outputs as JSON ----------

private fun json(s: String): JsonElement = JsonPrimitive(s)

private fun json(n: Number?): JsonElement = if (n == null) JsonNull else JsonPrimitive(n)

private fun jsonList(xs: List<String>): JsonElement = JsonArray(xs.map(::json))

private fun jsonObj(vararg pairs: Pair<String, JsonElement>): JsonElement = JsonObject(linkedMapOf(*pairs))

private fun <T> jsonMap(xs: List<T>, entry: (T) -> Pair<String, JsonElement>): JsonElement = JsonObject(xs.associate(entry))

object Conformance {
    /** Expectations that list a subset (per-criterion outcomes) are compared as a subset. */
    val SUBSET_KEYS = setOf("criteria", "unknownReasons")

    fun runVector(v: JsonObject): Map<String, JsonElement> {
        val merged = LinkedHashMap<String, JsonElement>()
        val persona = (v["persona"] as? JsonPrimitive)?.content
        merged.putAll(if (persona != null) ConformanceFiles.personaFacts(persona) else (v["facts"] as? JsonObject).orEmpty())
        merged.putAll((v["factsPatch"] as? JsonObject).orEmpty())
        val facts = Decode.facts(JsonObject(merged.filterValues { it !is JsonNull }))
        val trials = v.getValue("trials").jsonArray.map { ConformanceFiles.fixture(it.jsonPrimitive.content) }
        val now = v.getValue("now").jsonPrimitive.content
        val config = v["config"] as? JsonObject
        val base =
            ScreenInput(
                facts = facts,
                trials = trials,
                profile = Decode.profile(v["profile"]),
                verdicts = (v["verdicts"] as? JsonObject).orEmpty().mapValues { Verdict.valueOf(it.value.jsonPrimitive.content) },
                now = now,
                config = config?.get("shortlistSize")?.let { EngineConfig(it.jsonPrimitive.int) } ?: EngineConfig(),
            )

        val out = LinkedHashMap<String, JsonElement>()
        val summary = summarize(facts, now)
        out["summary"] = json(summary.text)
        out["summaryTokens"] = json(estimateTokens(summary.text))

        // Judge round: plan from the first screening, validate the replies, merge, then re-screen.
        val first = screen(base)
        val batchSize = config?.get("batchSize")?.jsonPrimitive?.int ?: MAX_BATCH_SIZE
        val batches = planJudging(first, trials, base.verdicts, batchSize)
        out["judgeBatches"] = JsonArray(batches.map { b -> jsonList(b.questions.map { it.qhash }) })
        batches.firstOrNull()?.let { out["prompt"] = json(buildJudgePrompt(summary, it)) }
        var verdicts = base.verdicts
        val validator = ArrayList<JsonElement>()
        (v["judgeReplies"] as? JsonArray).orEmpty().forEachIndexed { i, reply ->
            val batch = batches.getOrNull(i) ?: return@forEachIndexed
            val validated = validateJudgeReply(Decode.reply(reply.jsonObject), batch, summary)
            validator.add(JsonArray(validated.map { jsonObj("label" to json(it.label), "verdict" to json(it.verdict.name), "reason" to json(it.reason.name)) }))
            verdicts = mergeVerdicts(verdicts, validated)
        }
        out["validator"] = JsonArray(validator)
        out["verdictsAfter"] = JsonObject(verdicts.mapValues { json(it.value.name) })

        val input = base.copy(verdicts = verdicts)
        val results = screen(input)
        out["groups"] = jsonMap(results.trials) { it.nctId to json(it.group.name) }
        out["reasons"] = jsonMap(results.trials.filter { it.reasons.isNotEmpty() }) { it.nctId to jsonList(it.reasons) }
        out["openKey"] = jsonMap(results.trials.filter { it.openKey.isNotEmpty() }) { it.nctId to jsonList(it.openKey) }
        out["criteria"] = jsonMap(results.trials) { t -> t.nctId to jsonMap(t.criteria) { it.id to json(it.outcome.name) } }
        out["unknownReasons"] =
            jsonMap(results.trials) { t ->
                t.nctId to jsonMap(t.criteria.filter { it.unknownReasons.isNotEmpty() }) { c -> c.id to jsonList(c.unknownReasons.map { it.name }) }
            }
        out["ranking"] = jsonList(results.ranking)
        out["shortlist"] = jsonList(results.shortlist)
        out["excluded"] = jsonMap(results.excluded) { it.nctId to json(it.reason.name) }
        out["distances"] = jsonMap(results.trials) { it.nctId to json(it.distanceKm) }
        out["notYetChecked"] = jsonList(results.trials.filter { it.notYetChecked }.map { it.nctId })
        out["calendar"] =
            JsonArray(eligibilityCalendar(input, results).map { jsonObj("nctId" to json(it.nctId), "date" to json(it.date), "criteria" to jsonList(it.criteria)) })
        out["oneFactAway"] =
            JsonArray(
                oneFactAway(input, results).map {
                    jsonObj("fact" to json(it.fact), "settles" to json(it.settles), "score" to json(it.score), "trials" to jsonList(it.trials))
                },
            )
        out["nearMisses"] =
            JsonArray(nearMisses(input, results).map { jsonObj("nctId" to json(it.nctId), "criterion" to json(it.criterion), "reason" to json(it.reason.name)) })
        (v["doorCheckPlan"] as? JsonObject)?.let { p ->
            val plan = TreatmentPlan(p.getValue("therapyClass").jsonPrimitive.content, p.getValue("newMetastaticLine").jsonPrimitive.content == "true")
            val d = doorCheck(input, plan)
            fun strip(xs: List<DoorChange>) =
                JsonArray(xs.map { jsonObj("nctId" to json(it.nctId), "from" to json(it.from.name), "to" to json(it.to.name), "criteria" to jsonList(it.criteria)) })
            out["doorCheck"] = jsonObj("closes" to strip(d.closes), "opens" to strip(d.opens), "shifts" to strip(d.shifts))
        }
        return out
    }

    /** Jest `toEqual` on JSON: object key order is ignored, numbers compare by value. */
    fun deepEquals(expected: JsonElement, actual: JsonElement?): Boolean =
        when (expected) {
            is JsonObject -> actual is JsonObject && actual.keys == expected.keys && expected.all { (k, e) -> deepEquals(e, actual[k]) }
            is JsonArray -> actual is JsonArray && actual.size == expected.size && expected.indices.all { deepEquals(expected[it], actual[it]) }
            else -> primitiveEquals(expected, actual)
        }

    /** Jest `toMatchObject`: every expected key must match; arrays match element-wise. */
    fun matchesSubset(expected: JsonElement, actual: JsonElement?): Boolean =
        when (expected) {
            is JsonObject -> actual is JsonObject && expected.all { (k, e) -> matchesSubset(e, actual[k]) }
            is JsonArray -> actual is JsonArray && actual.size == expected.size && expected.indices.all { matchesSubset(expected[it], actual[it]) }
            else -> primitiveEquals(expected, actual)
        }

    private fun primitiveEquals(expected: JsonElement, actual: JsonElement?): Boolean {
        if (expected is JsonNull || actual is JsonNull) return expected == actual
        val e = expected as? JsonPrimitive ?: return false
        val a = actual as? JsonPrimitive ?: return false
        if (e.isString || a.isString) return e.isString && a.isString && e.content == a.content
        val en = e.content.toDoubleOrNull()
        val an = a.content.toDoubleOrNull()
        return if (en != null && an != null) en == an else e.content == a.content
    }
}
