package app.inclusion.domain.engine

import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** MAT-11: re-checking only what changed gives exactly the result of a full screening. */
class IncrementalTest {
    private val trials = ConformanceFiles.fixtureNames().map(ConformanceFiles::fixture)
    private val profile = LocationProfile(39.96, -83.0, 160.0)

    private fun persona(name: String): Facts = Decode.facts(ConformanceFiles.personaFacts(name))

    private fun input(facts: Facts, verdicts: Verdicts = emptyMap(), now: String = "2026-11-20", p: LocationProfile? = profile, t: List<CriteriaProgram> = trials) =
        ScreenInput(facts, t, p, verdicts, now)

    @Test
    fun `an unchanged input re-evaluates nothing`() {
        val inc = IncrementalScreen()
        val i = input(persona("rosa"))
        assertEquals(screen(i), inc.screen(i))
        assertEquals(trials.distinctBy { it.nctId }.size, inc.lastEvaluated)
        assertEquals(screen(i), inc.screen(i))
        assertEquals(0, inc.lastEvaluated)
    }

    @Test
    fun `one edited fact re-checks only the trials that read it`() {
        val inc = IncrementalScreen()
        val facts = persona("rosa")
        inc.screen(input(facts))
        val edited = facts + ("ecog" to FactInput(RawValue.Num(2.0), "2026-11-01"))
        val readers = trials.distinctBy { it.nctId }.count { "ecog" in factsRead(it) }
        assertEquals(screen(input(edited)), inc.screen(input(edited)))
        assertEquals(readers, inc.lastEvaluated)
        assertTrue(readers < trials.size)
    }

    @Test
    fun `a new verdict re-checks only the trials that ask that question`() {
        val inc = IncrementalScreen()
        val facts = persona("mei")
        inc.screen(input(facts))
        val q = trials.flatMap { it.soft }.first()
        val v = mapOf(q.qhash to Verdict.APPLIES)
        assertEquals(screen(input(facts, v)), inc.screen(input(facts, v)))
        assertEquals(trials.distinctBy { it.nctId }.count { t -> t.soft.any { it.qhash == q.qhash } }, inc.lastEvaluated)
    }

    @Test
    fun `random edits, verdicts, bundles, places and days always match a full screening`() {
        val rnd = Random(20261118)
        for (name in listOf("rosa", "daniel", "mei")) {
            val inc = IncrementalScreen()
            var facts = persona(name)
            var verdicts: Verdicts = emptyMap()
            var now = "2026-11-20"
            var where: LocationProfile? = profile
            var bundle = trials
            val pool = facts.keys.toList()
            val questions = trials.flatMap { it.soft }.map { it.qhash }.distinct()
            repeat(60) { step ->
                when (rnd.nextInt(7)) {
                    0 -> facts = facts - pool[rnd.nextInt(pool.size)]
                    1 -> facts = facts + ("ecog" to FactInput(RawValue.Num(rnd.nextInt(0, 5).toDouble()), "2026-10-01"))
                    2 -> facts = facts + ("prior_lines_metastatic" to FactInput(RawValue.Num(rnd.nextInt(0, 6).toDouble())))
                    3 -> if (questions.isNotEmpty()) verdicts = verdicts + (questions[rnd.nextInt(questions.size)] to Verdict.entries[rnd.nextInt(3)])
                    4 -> bundle = if (rnd.nextBoolean()) trials.shuffled(rnd).drop(rnd.nextInt(3)) else trials.map { t ->
                        // A new bundle where one trial was amended (a rule dropped).
                        if (rnd.nextInt(4) == 0 && t.hard.isNotEmpty()) t.copy(hard = t.hard.drop(1), sourceHash = t.sourceHash + "x") else t
                    }
                    5 -> where = if (rnd.nextInt(3) == 0) null else LocationProfile(39.96, -83.0, listOf(50.0, 160.0, 5000.0)[rnd.nextInt(3)])
                    else -> now = listOf("2026-11-20", "2026-12-15", "2027-02-01")[rnd.nextInt(3)]
                }
                val i = input(facts, verdicts, now, where, bundle)
                assertEquals(screen(i), inc.screen(i), "$name step $step")
            }
        }
    }

    @Test
    fun `facts read cover the scope fact, every rule and every question`() {
        val t = trials.first()
        val read = factsRead(t)
        assertTrue("primary_cancer" in read)
        assertTrue(t.soft.flatMap { it.facts }.all { it in read })
        assertTrue(read.size > 1)
    }
}
