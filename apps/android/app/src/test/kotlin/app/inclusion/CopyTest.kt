package app.inclusion

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/**
 * UX-01: calm language, over every Android string resource in all five languages. Never tell a
 * patient they are "eligible", never promise a cure, never put a percentage on a match. PRV-11: the
 * lock-screen text is exactly the quiet copy.
 */
class CopyTest {
    private val res = File(System.getProperty("user.dir")).let { d -> listOf(File(d, "src/main/res"), File(d, "app/src/main/res")).first { it.isDirectory } }

    private fun strings(dir: String): Map<String, String> {
        val f = File(res, "$dir/strings.xml")
        val doc = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(f)
        val nodes = doc.getElementsByTagName("string")
        return (0 until nodes.length).associate { i ->
            val n = nodes.item(i)
            n.attributes.getNamedItem("name").nodeValue to n.textContent.replace("\\'", "'").replace("\\\"", "\"")
        }
    }

    private val languages = mapOf("values" to "en", "values-fr" to "fr", "values-es" to "es", "values-de" to "de", "values-it" to "it")

    /** "Eligible" in each language, and promises a patient app must never make. */
    private val banned: Map<String, List<Regex>> = mapOf(
        "en" to listOf(Regex("""\beligib(le|ility)\b(?! criteria)""", RegexOption.IGNORE_CASE), Regex("""\bwill (cure|work)\b|\bguarantee""", RegexOption.IGNORE_CASE)),
        "fr" to listOf(Regex("""\béligib(le|les|ilité)\b""", RegexOption.IGNORE_CASE), Regex("""\bguéri(r|ra)\b""", RegexOption.IGNORE_CASE)),
        "es" to listOf(Regex("""\belegib(le|les|ilidad)\b""", RegexOption.IGNORE_CASE), Regex("""\bcurará\b""", RegexOption.IGNORE_CASE)),
        "de" to listOf(Regex("""teilnahmeberechtigt|\bgeeignet für die studie""", RegexOption.IGNORE_CASE), Regex("""\bheilt\b""", RegexOption.IGNORE_CASE)),
        "it" to listOf(Regex("""\b(idone[oaie]|eleggibil[ei])\b""", RegexOption.IGNORE_CASE), Regex("""\bguarirà\b""", RegexOption.IGNORE_CASE)),
    )

    /** A percentage next to a match or a chance, in any of the five languages. */
    private val percentMatch = Regex("""\d+\s*%\s*(chance|match|de chance|de probabilidad|Chance|Übereinstimmung|di probabilità|probabilit)""", RegexOption.IGNORE_CASE)

    @Test
    fun `no string calls a patient eligible, promises a cure or scores a match`() {
        val bad = languages.flatMap { (dir, lang) ->
            strings(dir).filter { (_, s) ->
                // Quoting the banned word to forbid it is fine.
                val text = s.replace(Regex("""[“”"«»„]\s*(eligible|éligible|elegible)\s*[“”"«»]""", RegexOption.IGNORE_CASE), "")
                banned.getValue(lang).any { it.containsMatchIn(text) } || percentMatch.containsMatchIn(text)
            }.map { "$dir/${it.key}: ${it.value}" }
        }
        assertEquals(emptyList(), bad)
    }

    @Test
    fun `the lock screen only ever says Inclusion has an update`() {
        val en = strings("values")
        assertEquals("Inclusion has an update", en["android_notify_publicText"])
        for ((dir, _) in languages) {
            val s = strings(dir)
            val public = s.getValue("android_notify_publicText")
            assertTrue(public.startsWith("Inclusion"), "$dir: $public")
            // Notification text never names a condition, a treatment or a body part.
            for (k in listOf("android_notify_publicText", "android_notify_reminder", "android_notify_progress", "android_notify_working", "android_notify_paused")) {
                val v = s.getValue(k)
                assertTrue(Regex("""cancer|krebs|cáncer|tumou?r|her2|egfr|chemo""", RegexOption.IGNORE_CASE).find(v) == null, "$dir/$k: $v")
            }
        }
    }

    @Test
    fun `every language has every Android key`() {
        val en = strings("values").keys
        for (dir in languages.keys) {
            val missing = en.filter { it.startsWith("android_") } - strings(dir).keys
            assertEquals(emptyList(), missing, dir)
        }
    }
}
