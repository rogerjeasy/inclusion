// The Oncologist Brief (CARE-01), built on the device and never sent to Inclusion: confirmed facts,
// the ranked questions (records that disagree first), possible trials with NCT IDs, criteria
// status and the nearest site, Door Check results and Calendar dates. One document, two outputs:
// a real PDF (android.graphics.pdf.PdfDocument) shared through the share sheet, and the print view.
package app.inclusion.ui

import android.content.Context
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Html
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import app.inclusion.R
import app.inclusion.application.PatientView
import app.inclusion.application.briefSymptomStory
import app.inclusion.application.careTeamQuestions
import app.inclusion.application.conflictValues
import app.inclusion.application.conflictedFacts
import app.inclusion.domain.engine.Group
import app.inclusion.domain.engine.Outcome
import app.inclusion.domain.engine.factDef
import app.inclusion.records.FactStatus
import java.io.File
import java.time.Instant

data class BriefLine(val text: String, val bold: Boolean = false, val italic: Boolean = false, val indent: Boolean = false)

data class BriefSection(val title: String, val lines: List<BriefLine>)

data class BriefDocument(val title: String, val subtitle: String, val sections: List<BriefSection>, val disclaimer: String)

/** Builds the brief in the person's language from what is on the device; null without results. */
fun briefDocument(ctx: Context, view: PatientView, nowIso: String = Instant.now().toString()): BriefDocument? {
    val insights = view.insights ?: return null
    val facts = view.state.facts.values.filter { it.status == FactStatus.CONFIRMED }.sortedBy { factDef(it.id)?.n ?: 0 }
    val disputed = conflictedFacts(view.state.facts)
    val questions = careTeamQuestions(insights.results, insights.impacts, facts.map { it.id }.toSet(), conflicts = disputed)
    val trials = insights.results.trials.filter { it.group != Group.NOT_A_MATCH }.take(15)
    val sections = ArrayList<BriefSection>()
    sections += BriefSection(ctx.getString(R.string.brief_briefFacts), facts.map { f ->
        BriefLine("${ctx.factLabel(f.id)}: ${ctx.valueLabel(f.id, f.value)}" + (f.candidate.observedAt?.let { " (${ctx.formatDate(it)})" } ?: ""))
    })
    sections += BriefSection(ctx.getString(R.string.brief_questions), questions.mapIndexed { i, q ->
        val text = if (q.fact in disputed) {
            val values = view.state.facts[q.fact]?.let { f -> conflictValues(f).joinToString(" / ") { c -> ctx.valueLabel(q.fact, c.value) + ((c.observedAt ?: c.source.date)?.let { ", " + ctx.formatDate(it) } ?: "") } }.orEmpty()
            ctx.t(R.string.android_brief_conflictQuestion, "fact" to ctx.factLabel(q.fact), "values" to values)
        } else ctx.t(R.string.brief_question, "fact" to ctx.factLabel(q.fact))
        BriefLine("${i + 1}. $text")
    })
    if (disputed.isNotEmpty()) sections += BriefSection(ctx.getString(R.string.android_brief_conflictsTitle), disputed.flatMap { id ->
        val f = view.state.facts.getValue(id)
        listOf(BriefLine(ctx.factLabel(id), bold = true)) + conflictValues(f).map { c ->
            BriefLine(ctx.valueLabel(id, c.value) + " · " + ctx.briefSourceLabel(c.source.document.name) + ((c.observedAt ?: c.source.date)?.let { ", " + ctx.formatDate(it) } ?: ""), indent = true)
        }
    })
    sections += BriefSection(ctx.getString(R.string.brief_briefTrials), trials.flatMap { tr ->
        val p = view.programsById[tr.nctId] ?: return@flatMap emptyList()
        val site = tr.nearestSite?.let { p.sites.getOrNull(it) }
        val open = (tr.openKey + tr.openOther).toSet()
        val spans = tr.criteria.filter { it.id in open }.take(3).map { it.span.take(160) }
        val pass = tr.criteria.count { it.outcome == Outcome.PASS }
        val openRules = tr.criteria.count { it.outcome == Outcome.OPEN }
        listOfNotNull(
            BriefLine("${p.title} (${tr.nctId})", bold = true),
            BriefLine(ctx.key("groups_${tr.group.name}") + " · " + ctx.t(R.string.android_brief_criteria, "pass" to ctx.t(if (pass == 1) R.string.android_brief_criteriaPassOne else R.string.android_brief_criteriaPassOther, "count" to pass), "open" to ctx.t(if (openRules == 1) R.string.android_brief_criteriaOpenOne else R.string.android_brief_criteriaOpenOther, "count" to openRules)), indent = true),
            site?.let { BriefLine(ctx.t(R.string.android_brief_sites, "site" to listOfNotNull(it.facility, it.city, it.state).joinToString(", ")) + (tr.distanceKm?.let { km -> " · " + ctx.t(R.string.common_km, "km" to ctx.formatNumber(km)) } ?: ""), indent = true) },
            spans.takeIf { it.isNotEmpty() }?.let { BriefLine(ctx.getString(R.string.brief_briefOpen) + " " + it.joinToString("; "), italic = true, indent = true) },
        )
    })
    if (insights.calendar.isNotEmpty()) sections += BriefSection(ctx.getString(R.string.brief_briefCalendar), insights.calendar.take(10).map {
        BriefLine(ctx.t(R.string.android_brief_possibleFrom, "id" to it.nctId, "date" to ctx.formatDate(it.date)))
    })
    if (view.doorChecks.isNotEmpty()) sections += BriefSection(ctx.getString(R.string.brief_briefDoor), view.doorChecks.map { d ->
        BriefLine(ctx.t(R.string.brief_briefDoorLine, "drug" to ctx.key("values_${d.label}", d.label), "closes" to d.closes.size, "opens" to d.opens.size))
    })
    ctx.crossroadsBriefSection(view.state.crossroadsBrief)?.let { sections += it }
    briefSymptomStory(view.state.pulse, view.today)?.let { sections += ctx.symptomStorySection(it) }
    return BriefDocument(
        title = ctx.getString(R.string.brief_briefTitle) + if (view.isDemo) " · " + ctx.getString(R.string.common_synthetic) else "",
        subtitle = ctx.t(R.string.brief_briefFor, "date" to ctx.formatDate(nowIso)),
        sections = sections.filter { it.lines.isNotEmpty() },
        disclaimer = ctx.getString(R.string.brief_briefDisclaimer),
    )
}

fun BriefDocument.toHtml(): String {
    fun e(s: String) = Html.escapeHtml(s)
    return buildString {
        append("<html><head><meta charset='utf-8'><style>body{font-family:sans-serif;font-size:12px;line-height:1.4}h1{font-size:18px}h2{font-size:14px;margin-top:16px}.i{margin-left:16px}</style></head><body>")
        append("<h1>${e(title)}</h1><p>${e(subtitle)}</p>")
        for (s in sections) {
            append("<h2>${e(s.title)}</h2>")
            for (l in s.lines) {
                var t = e(l.text)
                if (l.bold) t = "<b>$t</b>"
                if (l.italic) t = "<i>$t</i>"
                append("<p class='${if (l.indent) "i" else ""}'>$t</p>")
            }
        }
        append("<p><i>${e(disclaimer)}</i></p></body></html>")
    }
}

private const val PAGE_W = 595 // A4 at 72 dpi
private const val PAGE_H = 842
private const val MARGIN = 48

/** Lays the brief out on A4 pages (two passes, so every page says "Page n of total") and writes it. */
fun BriefDocument.writePdf(ctx: Context, out: File) {
    val width = PAGE_W - 2 * MARGIN
    val body = TextPaint(TextPaint.ANTI_ALIAS_FLAG).apply { textSize = 10.5f; color = 0xFF1B1C1A.toInt() }
    fun paint(size: Float, bold: Boolean, italic: Boolean) = TextPaint(body).apply {
        textSize = size
        typeface = Typeface.create(Typeface.SANS_SERIF, when {
            bold && italic -> Typeface.BOLD_ITALIC
            bold -> Typeface.BOLD
            italic -> Typeface.ITALIC
            else -> Typeface.NORMAL
        })
    }
    data class Block(val text: String, val paint: TextPaint, val indent: Int, val before: Int)
    val blocks = ArrayList<Block>()
    blocks += Block(title, paint(18f, true, false), 0, 0)
    blocks += Block(subtitle, paint(10f, false, true), 0, 6)
    for (s in sections) {
        blocks += Block(s.title, paint(13f, true, false), 0, 16)
        for (l in s.lines) blocks += Block(l.text, paint(10.5f, l.bold, l.italic), if (l.indent) 14 else 0, 4)
    }
    blocks += Block(disclaimer, paint(9f, false, true), 0, 18)

    fun layout(b: Block) = StaticLayout.Builder.obtain(b.text, 0, b.text.length, b.paint, width - b.indent)
        .setAlignment(Layout.Alignment.ALIGN_NORMAL).setLineSpacing(0f, 1.15f).build()

    // Pass 1: where each block goes.
    val bottom = PAGE_H - MARGIN - 20
    data class Placed(val layout: StaticLayout, val page: Int, val y: Int, val indent: Int)
    val placed = ArrayList<Placed>()
    var page = 0
    var y = MARGIN
    for (b in blocks) {
        val l = layout(b)
        if (y + b.before + l.height > bottom && y > MARGIN) { page++; y = MARGIN } else y += b.before
        placed += Placed(l, page, y, b.indent)
        y += l.height
    }
    val total = page + 1

    // Pass 2: draw.
    val doc = PdfDocument()
    try {
        val footer = paint(8.5f, false, false)
        for (p in 0 until total) {
            val pg = doc.startPage(PdfDocument.PageInfo.Builder(PAGE_W, PAGE_H, p + 1).create())
            val c = pg.canvas
            for (item in placed.filter { it.page == p }) {
                c.save()
                c.translate((MARGIN + item.indent).toFloat(), item.y.toFloat())
                item.layout.draw(c)
                c.restore()
            }
            c.drawText(ctx.t(R.string.android_brief_pdfPage, "n" to p + 1, "total" to total), MARGIN.toFloat(), (PAGE_H - MARGIN + 6).toFloat(), footer)
            doc.finishPage(pg)
        }
        out.parentFile?.mkdirs()
        out.outputStream().use { doc.writeTo(it) }
    } finally {
        doc.close()
    }
}
