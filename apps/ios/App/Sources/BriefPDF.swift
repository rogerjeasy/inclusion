// The Oncologist Brief as a PDF (CARE-01), drawn on the device with UIGraphicsPDFRenderer: confirmed
// facts, records that disagree, the ranked questions, possible matches with their NCT IDs, criteria
// status and nearest recruiting site, Door Check results and the Calendar. It is written to a
// protected temporary file only to hand to the share sheet, and deleted when the sheet closes (and
// by Panic Wipe). Nothing is sent to Inclusion.
import InclusionApplication
import InclusionDomain
import InclusionRecords
import UIKit

enum BriefPDF {
    private static var dir: URL { FileManager.default.temporaryDirectory.appendingPathComponent("brief", isDirectory: true) }

    /// Renders the brief and returns the file to share, or nil if it couldn't be written.
    @MainActor
    static func write(_ doc: BriefDocument, demo: Bool) -> URL? {
        discard()
        let url = dir.appendingPathComponent(t("brief_briefTitle").replacingOccurrences(of: " ", with: "-") + ".pdf")
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try render(doc, demo: demo).write(to: url, options: [.atomic, .completeFileProtection])
            return url
        } catch { return nil }
    }

    static func discard() { try? FileManager.default.removeItem(at: dir) }

    // MARK: Layout

    private static let page = CGRect(x: 0, y: 0, width: 612, height: 792) // US Letter, points
    private static let margin: CGFloat = 48

    static func render(_ doc: BriefDocument, demo: Bool) -> Data { render(content(doc, demo: demo), title: t("brief_briefTitle")) }

    /// Lays attributed text out on US Letter pages with page numbers (also the Symptom Story's PDF).
    static func render(_ text: NSAttributedString, title: String) -> Data {
        let storage = NSTextStorage(attributedString: text)
        let layout = NSLayoutManager()
        storage.addLayoutManager(layout)
        let body = CGSize(width: page.width - 2 * margin, height: page.height - 2 * margin - 24)
        var containers: [NSTextContainer] = []
        repeat {
            let c = NSTextContainer(size: body)
            c.lineFragmentPadding = 0
            layout.addTextContainer(c)
            containers.append(c)
        } while layout.glyphRange(for: containers.last!).upperBound < layout.numberOfGlyphs && containers.count < 40
        let meta = [kCGPDFContextTitle as String: title, kCGPDFContextCreator as String: "Inclusion"]
        let format = UIGraphicsPDFRendererFormat()
        format.documentInfo = meta
        return UIGraphicsPDFRenderer(bounds: page, format: format).pdfData { ctx in
            for (i, c) in containers.enumerated() {
                ctx.beginPage()
                let range = layout.glyphRange(for: c)
                let origin = CGPoint(x: margin, y: margin)
                layout.drawBackground(forGlyphRange: range, at: origin)
                layout.drawGlyphs(forGlyphRange: range, at: origin)
                let footer = NSAttributedString(string: t("ios_pdf_page", ["n": i + 1, "total": containers.count]), attributes: style(.caption, color: .secondaryLabel))
                footer.draw(at: CGPoint(x: margin, y: page.height - margin))
            }
        }
    }

    enum Kind { case title, heading, strong, body, caption }

    static func style(_ k: Kind, color: UIColor = .label) -> [NSAttributedString.Key: Any] {
        let font: UIFont = switch k {
        case .title: .systemFont(ofSize: 22, weight: .bold)
        case .heading: .systemFont(ofSize: 15, weight: .semibold)
        case .strong: .systemFont(ofSize: 11, weight: .semibold)
        case .body: .systemFont(ofSize: 11)
        case .caption: .systemFont(ofSize: 9)
        }
        let p = NSMutableParagraphStyle()
        p.paragraphSpacing = k == .heading ? 4 : 2
        p.paragraphSpacingBefore = k == .heading ? 12 : 0
        // Black on white in the PDF, whatever the app's theme.
        let resolved = color.resolvedColor(with: UITraitCollection(userInterfaceStyle: .light))
        return [.font: font, .foregroundColor: resolved, .paragraphStyle: p]
    }

    private static func sourceText(_ s: FactSource) -> String {
        let doc = briefSourceLabel(s.document.rawValue)
        return s.date.map { t("ios_contradiction_line", ["source": doc, "date": formatDate($0)]) } ?? doc
    }

    static func content(_ doc: BriefDocument, demo: Bool) -> NSAttributedString {
        let out = NSMutableAttributedString()
        func add(_ s: String, _ k: Kind = .body, color: UIColor = .label) { out.append(NSAttributedString(string: s + "\n", attributes: style(k, color: color))) }
        add(t("brief_briefTitle"), .title)
        add(t("brief_briefFor", ["date": formatDate(doc.createdAt)]), .caption, color: .secondaryLabel)
        if demo { add(t("demo_banner"), .strong) }

        add(t("brief_briefFacts"), .heading)
        if doc.facts.isEmpty { add(t("brief_noBrief")) }
        for f in doc.facts {
            let value = valueLabel(f.id, f.value) + (f.qualifier.map { " (\($0))" } ?? "")
            let measured = f.observedAt.map { " · " + t("facts_observed", ["date": formatDate($0)]) } ?? ""
            add("\(factLabel(f.id)): \(value)", .strong)
            add(sourceText(FactSource(document: f.document, date: f.sourceDate)) + measured + (f.quote.map { " · “\($0)”" } ?? ""), .caption, color: .secondaryLabel)
        }

        if !doc.disagreements.isEmpty {
            add(t("ios_pdf_disagree"), .heading)
            for d in doc.disagreements {
                add(factLabel(d.id), .strong)
                for c in d.values { add("• \(valueLabel(d.id, c.value))\(c.qualifier.map { " (\($0))" } ?? ""): \(sourceText(c.source))") }
            }
        }

        add(t("brief_questions"), .heading)
        if doc.questions.isEmpty { add(t("brief_noQuestions")) }
        for (i, q) in doc.questions.enumerated() {
            add("\(i + 1). " + (q.conflict ? t("ios_contradiction_question", ["fact": factLabel(q.fact)]) : t("brief_question", ["fact": factLabel(q.fact)])))
            if q.settles > 0 { add("    " + t(q.settles == 1 ? "brief_questionSettlesOne" : "brief_questionSettlesOther", ["count": q.settles]), .caption, color: .secondaryLabel) }
            else if let n = q.openIn { add("    " + t(n == 1 ? "brief_questionOpenInOne" : "brief_questionOpenInOther", ["count": n]), .caption, color: .secondaryLabel) }
        }

        add(t("brief_briefTrials"), .heading)
        for tr in doc.trials {
            add("\(tr.title) (\(tr.nctId))", .strong)
            let phase = tr.phase.map { key("phases_\($0.rawValue)") }.joined(separator: " / ")
            add([key("groups_\(tr.group.rawValue)"), phase, tr.distanceKm.map { t("common_km", ["km": formatNumber($0)]) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
            add(t("ios_pdf_rules", ["pass": tr.pass, "open": tr.open, "fail": tr.fail]))
            if let s = tr.site {
                let place = [s.facility, s.city, s.state].compactMap { $0 }.joined(separator: ", ") + (s.contact?.phone.map { " · \($0)" } ?? "")
                add(t("ios_pdf_site", ["site": place]))
            }
            add(t("ios_pdf_sites", ["count": tr.recruitingSites]), .caption, color: .secondaryLabel)
            if tr.stale, let u = tr.lastUpdated { add(t("ios_pdf_stale", ["date": formatDate(u)]), .caption) }
            if !tr.openRules.isEmpty {
                add(t("brief_briefOpen"), .caption)
                for r in tr.openRules { add("• “\(r)”", .caption, color: .secondaryLabel) }
            }
        }

        if !doc.doorChecks.isEmpty {
            add(t("brief_briefDoor"), .heading)
            for d in doc.doorChecks {
                add(t("brief_briefDoorLine", ["drug": key("values_\(d.label)", d.label), "closes": d.closes.count, "opens": d.opens.count]), .strong)
                for i in d.closes { add("− \(i.title) (\(i.nctId))", .caption) }
                for i in d.opens { add("+ \(i.title) (\(i.nctId))", .caption) }
            }
        }

        let crossroads = crossroadsBriefLines(doc.crossroads)
        if !crossroads.isEmpty {
            add(t("crossroads_briefTitle"), .heading)
            for line in crossroads { add(line.text, line.strong ? .strong : .caption) }
        }

        if let story = doc.symptomStory { SymptomStoryPDF.append(story, to: out) }

        if !doc.calendar.isEmpty {
            add(t("brief_briefCalendar"), .heading)
            for c in doc.calendar { add(t("ios_pdf_calendarLine", ["title": c.title, "id": c.nctId, "date": formatDate(c.date)])) }
        }

        add("", .body)
        add(t("brief_briefDisclaimer"), .caption, color: .secondaryLabel)
        add(t("common_onlyTeam"), .caption, color: .secondaryLabel)
        return out
    }
}
