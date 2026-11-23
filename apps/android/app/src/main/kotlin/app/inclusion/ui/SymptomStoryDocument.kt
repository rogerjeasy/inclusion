// Daily Pulse's weekly Symptom Story (mirror apps/web/src/ui/components/pulse/SymptomStoryDocument.tsx):
// one printable page from the Pulse screen through the print service, and the same section in the
// Oncologist Brief's PDF, its print view and its screen. The patient's own PRO-CTCAE ratings, day by
// day; no interpretation, no diagnosis. Built on the device; the print view loads nothing.
package app.inclusion.ui

import android.content.Context
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import app.inclusion.R
import app.inclusion.domain.pulse.SymptomStory
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle

private fun Context.shortDay(iso: String): String = runCatching {
    val d = LocalDate.parse(iso)
    val locale = resources.configuration.locales[0]
    d.dayOfWeek.getDisplayName(TextStyle.SHORT, locale) + " " + d.format(DateTimeFormatter.ofPattern("d", locale))
}.getOrDefault(iso)

private fun Context.celsius(v: Double) = "${formatNumber(v)} °C"

/** The story as brief lines: the week, the counts, then one row per symptom and the temperatures. */
fun Context.symptomStorySection(story: SymptomStory): BriefSection {
    val lines = arrayListOf(BriefLine(t(R.string.pulse_story_period, "from" to formatDate(story.from), "to" to formatDate(story.to)), italic = true))
    if (story.logged == 0) {
        lines += BriefLine(getString(R.string.pulse_story_empty))
    } else {
        lines += listOf(
            t(R.string.pulse_story_logged, "count" to story.logged),
            t(R.string.pulse_story_redDays, "count" to story.red),
            t(R.string.pulse_story_amberDays, "count" to story.amber),
            story.temperature.max?.let { t(R.string.pulse_story_temperatureMax, "value" to celsius(it)) } ?: getString(R.string.pulse_story_temperatureNone),
            t(R.string.pulse_story_feverDays, "count" to story.temperature.feverDays),
        ).map { BriefLine("• $it") }
        if (story.symptoms.isEmpty()) {
            lines += BriefLine(getString(R.string.pulse_story_noSymptoms))
        } else {
            lines += BriefLine(getString(R.string.pulse_story_symptom) + ": " + story.days.joinToString(" · ") { shortDay(it) }, italic = true)
            for (s in story.symptoms) {
                val values = s.values.joinToString("  ") { it?.toString() ?: "·" }
                lines += BriefLine("${key("pulse_symptoms_${s.symptom}", s.symptom)}: $values  (${getString(R.string.pulse_story_worst)} ${s.worst})", bold = true, indent = true)
            }
            story.temperature.max?.let { max ->
                val values = story.temperature.values.joinToString("  ") { v -> v?.let { formatNumber(it) } ?: "·" }
                lines += BriefLine("${getString(R.string.pulse_trends_temperature)}: $values  (${getString(R.string.pulse_story_worst)} ${celsius(max)})", bold = true, indent = true)
            }
        }
    }
    lines += BriefLine(getString(R.string.pulse_story_footer), italic = true)
    return BriefSection(getString(R.string.pulse_story_briefTitle), lines)
}

/** The weekly story on its own page, for the print service. */
fun symptomStoryDocument(ctx: Context, story: SymptomStory, demo: Boolean, nowIso: String = Instant.now().toString()) = BriefDocument(
    title = ctx.getString(R.string.pulse_story_title) + if (demo) " · " + ctx.getString(R.string.common_synthetic) else "",
    subtitle = ctx.t(R.string.brief_briefFor, "date" to ctx.formatDate(nowIso)),
    sections = listOf(ctx.symptomStorySection(story)),
    disclaimer = ctx.getString(R.string.common_onlyTeam),
)

/** "Print the Symptom Story": the system print dialog (Save as PDF, or a printer). */
@Composable
fun PrintStoryButton(story: SymptomStory, demo: Boolean) {
    val ctx = LocalContext.current
    OutlinedButton(
        onClick = { print(ctx, symptomStoryDocument(ctx, story, demo).toHtml(), "Inclusion Symptom Story") },
        enabled = story.logged > 0,
        modifier = Modifier.heightIn(min = Tap),
    ) { Text(t(R.string.pulse_story_print)) }
}

/** The story's lines on the brief screen. */
@Composable
fun StoryLines(story: SymptomStory) {
    val ctx = LocalContext.current
    for (l in ctx.symptomStorySection(story).lines) if (l.italic) Muted(l.text) else Text(l.text)
}
