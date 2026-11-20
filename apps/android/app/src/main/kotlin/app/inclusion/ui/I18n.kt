// The translator. Every string comes from the resources generated from the web catalogs
// (nativeCatalogs.test.ts); {placeholders} are filled here, exactly as the web's t() does.
// Dates, numbers and units are formatted with the active locale (AGENTS.md §5.4).
package app.inclusion.ui

import android.content.Context
import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import app.inclusion.domain.engine.RawValue
import app.inclusion.domain.engine.factDef
import app.inclusion.domain.generated.FactKind
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

fun fill(template: String, params: Array<out Pair<String, Any?>>): String =
    Regex("\\{(\\w+)\\}").replace(template) { m -> params.firstOrNull { it.first == m.groupValues[1] }?.second?.toString() ?: m.value }

@Composable
fun t(@StringRes id: Int, vararg params: Pair<String, Any?>): String = fill(stringResource(id), params)

fun Context.t(@StringRes id: Int, vararg params: Pair<String, Any?>): String = fill(getString(id), params)

/** A catalog key by name ("values_LOW"), or the fallback when the catalog has no such key. */
fun Context.key(name: String, fallback: String = name): String {
    val id = resources.getIdentifier(name, "string", packageName)
    return if (id == 0) fallback else getString(id)
}

@Composable
fun key(name: String, fallback: String = name): String = LocalContext.current.key(name, fallback)

fun Context.factLabel(id: String) = key("factLabels_$id", id)

/** Where a fact came from, as the care team reads it in the brief (third person, not "your"). */
fun Context.briefSourceLabel(document: String) = key("briefDocuments_$document", key("documents_$document", document))

fun Context.formatNumber(n: Double): String = NumberFormat.getNumberInstance(resources.configuration.locales[0]).format(n)

fun Context.formatDate(iso: String): String = runCatching {
    val d = if (iso.length > 10) Instant.parse(iso).atZone(ZoneId.systemDefault()).toLocalDate() else LocalDate.parse(iso)
    d.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(resources.configuration.locales[0]))
}.getOrDefault(iso)

/** A fact's value in the patient's language, with its unit. */
fun Context.valueLabel(factId: String, value: RawValue): String {
    val def = factDef(factId)
    return when (value) {
        is RawValue.Text -> if (def?.kind == FactKind.DATE) formatDate(value.value) else key("values_${value.value}", value.value)
        is RawValue.Num -> formatNumber(value.value) + (def?.unit?.let { " $it" } ?: "")
        is RawValue.Bool -> getString(if (value.value) app.inclusion.R.string.values_yes else app.inclusion.R.string.values_no)
        is RawValue.Items -> value.items.mapNotNull { (it as? RawValue.Text)?.value }.let { m ->
            if (m.isEmpty()) getString(app.inclusion.R.string.values_NONE) else m.joinToString(", ") { key("values_$it", it) }
        }
        else -> "—"
    }
}
