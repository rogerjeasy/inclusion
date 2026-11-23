// Daily Pulse's weekly Symptom Story (mirror apps/web/src/ui/components/pulse/SymptomStoryDocument.tsx):
// one printable page from the Pulse screen, shared from the share sheet (which offers Print), and the
// same section in the Oncologist Brief's PDF and on its screen. The patient's own PRO-CTCAE ratings,
// day by day; no interpretation, no diagnosis. The file is written with complete file protection to
// a temporary folder only for the share sheet, and deleted when the sheet closes (and by Panic Wipe).
import InclusionApplication
import InclusionDomain
import SwiftUI
import UIKit

/// The story as plain lines, shared by the PDF and the screens.
struct StoryLine: Hashable {
    enum Kind { case period, fact, row, note }
    let text: String
    let kind: Kind
}

private func shortDay(_ iso: String) -> String {
    isoDate(iso)?.formatted(.dateTime.weekday(.abbreviated).day()) ?? iso
}

private func temperatureText(_ v: Double) -> String { "\(formatNumber(v)) °C" }

func storyLines(_ story: SymptomStory) -> [StoryLine] {
    var out = [StoryLine(text: t("pulse_story_period", ["from": formatDate(story.from), "to": formatDate(story.to)]), kind: .period)]
    if story.logged == 0 {
        out.append(StoryLine(text: t("pulse_story_empty"), kind: .fact))
    } else {
        out += [
            t("pulse_story_logged", ["count": story.logged]),
            t("pulse_story_redDays", ["count": story.red]),
            t("pulse_story_amberDays", ["count": story.amber]),
            story.temperature.max.map { t("pulse_story_temperatureMax", ["value": temperatureText($0)]) } ?? t("pulse_story_temperatureNone"),
            t("pulse_story_feverDays", ["count": story.temperature.feverDays]),
        ].map { StoryLine(text: "• " + $0, kind: .fact) }
        if story.symptoms.isEmpty {
            out.append(StoryLine(text: t("pulse_story_noSymptoms"), kind: .fact))
        } else {
            out.append(StoryLine(text: "\(t("pulse_story_symptom")): " + story.days.map(shortDay).joined(separator: " · "), kind: .note))
            for s in story.symptoms {
                let values = s.values.map { $0.map(String.init) ?? "·" }.joined(separator: "  ")
                out.append(StoryLine(text: "\(key("pulse_symptoms_\(s.symptom)", s.symptom)): \(values)  (\(t("pulse_story_worst")) \(s.worst))", kind: .row))
            }
            if let max = story.temperature.max {
                let values = story.temperature.values.map { $0.map(formatNumber) ?? "·" }.joined(separator: "  ")
                out.append(StoryLine(text: "\(t("pulse_trends_temperature")): \(values)  (\(t("pulse_story_worst")) \(temperatureText(max)))", kind: .row))
            }
        }
    }
    out.append(StoryLine(text: t("pulse_story_footer"), kind: .note))
    return out
}

enum SymptomStoryPDF {
    private static var dir: URL { FileManager.default.temporaryDirectory.appendingPathComponent("story", isDirectory: true) }

    /// The brief's section: a heading and the story's lines.
    static func append(_ story: SymptomStory, to out: NSMutableAttributedString) {
        out.append(NSAttributedString(string: t("pulse_story_briefTitle") + "\n", attributes: BriefPDF.style(.heading)))
        for line in storyLines(story) {
            let kind: BriefPDF.Kind = switch line.kind { case .period, .note: .caption; case .fact: .body; case .row: .strong }
            out.append(NSAttributedString(string: line.text + "\n", attributes: BriefPDF.style(kind, color: line.kind == .fact || line.kind == .row ? .label : .secondaryLabel)))
        }
    }

    static func content(_ story: SymptomStory, demo: Bool) -> NSAttributedString {
        let out = NSMutableAttributedString()
        out.append(NSAttributedString(string: t("pulse_story_title") + "\n", attributes: BriefPDF.style(.title)))
        if demo { out.append(NSAttributedString(string: t("demo_banner") + "\n", attributes: BriefPDF.style(.strong))) }
        append(story, to: out)
        out.append(NSAttributedString(string: "\n" + t("common_onlyTeam") + "\n", attributes: BriefPDF.style(.caption, color: .secondaryLabel)))
        return out
    }

    /// Renders the weekly story and returns the file to share, or nil if it couldn't be written.
    @MainActor
    static func write(_ story: SymptomStory, demo: Bool) -> URL? {
        discard()
        let url = dir.appendingPathComponent(t("pulse_story_title").replacingOccurrences(of: " ", with: "-") + ".pdf")
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try BriefPDF.render(content(story, demo: demo), title: t("pulse_story_title")).write(to: url, options: [.atomic, .completeFileProtection])
            return url
        } catch { return nil }
    }

    static func discard() { try? FileManager.default.removeItem(at: dir) }
}

/// The story's lines on a screen (the brief's section).
struct StoryLinesView: View {
    let story: SymptomStory
    var body: some View {
        ForEach(storyLines(story), id: \.self) { line in
            switch line.kind {
            case .period, .note: Muted(line.text)
            case .fact: Text(line.text)
            case .row: Text(line.text).font(.callout.monospacedDigit())
            }
        }
    }
}

/// Print or share the weekly story from the Pulse screen (the share sheet offers Print).
struct StoryShareButton: View {
    let story: SymptomStory
    let demo: Bool
    @State private var file: SharedFile?
    @State private var failed = false
    var body: some View {
        Button {
            failed = false
            if let url = SymptomStoryPDF.write(story, demo: demo) { file = SharedFile(url: url) } else { failed = true }
        } label: { Label(t("pulse_story_print"), systemImage: "printer") }
            .buttonStyle(.bordered).tapTarget()
            .disabled(story.logged == 0)
            .sheet(item: $file, onDismiss: { SymptomStoryPDF.discard() }) { f in ActivityView(items: [f.url]) }
        if failed { Banner(text: t("ios_pdf_failed"), tone: .error) }
    }
}
