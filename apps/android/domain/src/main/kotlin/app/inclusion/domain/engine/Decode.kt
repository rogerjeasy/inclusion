// JSON → engine types (the bundle's criteria programs, cached verdicts, judge replies). Shared by the
// app, which reads the published bundle, and the conformance runner. Lenient where the engine is
// (predicates, fact values: anything it cannot use is unknown), strict elsewhere.
package app.inclusion.domain.engine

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
            diff = (o["diff"] as? JsonObject)?.let { d ->
                ProgramDiff(
                    fromVersion = d.getValue("fromVersion").jsonPrimitive.int,
                    changed = d.strings("changed"),
                    changedOn = d.str("changedOn"),
                    changes = (d["changes"] as? JsonArray).orEmpty().mapNotNull { c ->
                        val x = c as? JsonObject ?: return@mapNotNull null
                        val kind = x.str("kind")?.let { k -> RuleChangeKind.entries.firstOrNull { it.name == k } } ?: return@mapNotNull null
                        RuleChange(x.str("criterionId") ?: return@mapNotNull null, kind, x.str("rule"), x.str("before"), x.str("after"))
                    },
                    sitesChanged = (d["sitesChanged"] as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toIntOrNull(),
                )
            },
            family = (o["family"] as? JsonObject)?.let { f ->
                val id = f.str("id") ?: return@let null
                val size = (f["size"] as? JsonPrimitive)?.takeIf { !it.isString }?.content?.toIntOrNull() ?: return@let null
                if (size >= 2) TrialFamily(id, f.str("label"), size) else null
            },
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

