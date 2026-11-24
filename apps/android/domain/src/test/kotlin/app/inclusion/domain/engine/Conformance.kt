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
                // Rules settle what they can before the judge round, as screening does (settle-*.json).
                verdicts =
                    settleVerdicts(
                        trials,
                        facts,
                        (v["verdicts"] as? JsonObject).orEmpty().mapValues { Verdict.valueOf(it.value.jsonPrimitive.content) },
                        now,
                    ),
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
        (v["crossroadsPaths"] as? JsonArray)?.let { list ->
            val paths =
                list.map { el ->
                    val p = el.jsonObject
                    CrossroadsPath(
                        id = p.getValue("id").jsonPrimitive.content,
                        kind = CrossroadsPathKind.valueOf(p.getValue("kind").jsonPrimitive.content),
                        therapyClass = (p["therapyClass"] as? JsonPrimitive)?.content,
                        nctId = (p["nctId"] as? JsonPrimitive)?.content,
                    )
                }
            val months = (v["crossroadsStopMonths"] as? JsonPrimitive)?.double ?: 6.0
            val c = crossroads(input, paths, months)
            fun doors(xs: List<CrossroadsDoor>) = JsonArray(xs.map { jsonObj("nctId" to json(it.nctId), "criteria" to jsonList(it.criteria)) })
            fun opt(s: String?): JsonElement = if (s == null) JsonNull else json(s)
            out["crossroads"] =
                jsonObj(
                    "openNow" to jsonList(c.openNow),
                    "stopAfterMonths" to json(c.stopAfterMonths),
                    "paths" to
                        JsonArray(
                            c.paths.map { o ->
                                jsonObj(
                                    "pathId" to json(o.pathId),
                                    "status" to json(o.status.name),
                                    "therapyClass" to opt(o.therapyClass),
                                    "startDate" to opt(o.startDate),
                                    "stopDate" to opt(o.stopDate),
                                    "ownGroup" to opt(o.ownGroup?.name),
                                    "openNow" to jsonList(o.openNow),
                                    "closed" to doors(o.closed),
                                    "stillOpen" to jsonList(o.stillOpen),
                                    "opened" to doors(o.opened),
                                    "opensOn" to JsonArray(o.opensOn.map { jsonObj("nctId" to json(it.nctId), "date" to json(it.date)) }),
                                    "travel" to
                                        (
                                            o.travel?.let {
                                                jsonObj(
                                                    "km" to json(it.km),
                                                    "roundTripMinutes" to json(it.roundTripMinutes),
                                                    "visitsPerMonthTenths" to json(it.visitsPerMonthTenths),
                                                    "monthlyMinutes" to json(it.monthlyMinutes),
                                                )
                                            } ?: JsonNull
                                        ),
                                    "timeline" to
                                        JsonArray(
                                            o.timeline.map { e ->
                                                val pairs = arrayListOf("kind" to json(e.kind.name), "date" to json(e.date), "day" to json(e.day))
                                                e.nctId?.let { pairs += "nctId" to json(it) }
                                                jsonObj(*pairs.toTypedArray())
                                            },
                                        ),
                                )
                            },
                        ),
                )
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
