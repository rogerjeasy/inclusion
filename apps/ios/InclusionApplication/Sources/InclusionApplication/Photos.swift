// Photo inputs on iOS: Report Snap (REC-08), the Results paper report (RBC-05) and the After-Visit
// Summary photo (Visit Loop). The on-device model on iOS (Apple's Foundation Models SystemLanguageModel)
// is given text only, so the photo
// is read by the device's own text recognition (PageReaderPort), then the existing text pipeline reads
// that text, and every quote is checked against it. The photo and its words never leave the device and
// are never stored: only the facts the person keeps are. A demo never reads a real photo: it
// "photographs" a synthetic page drawn on the device from its sample patient's own records.
import Foundation
import InclusionRecords

/// The words on one photographed page, in reading order.
public struct RecognizedPage: Sendable, Equatable {
    public let lines: [String]
    public init(lines: [String]) { self.lines = lines }
    public var text: String { lines.joined(separator: "\n") }
    public var isEmpty: Bool { lines.allSatisfy { $0.trimmingCharacters(in: .whitespaces).isEmpty } }
}

/// On-device text recognition, and the synthetic page the demo photographs. No network, no model.
public protocol PageReaderPort: Sendable {
    /// Reads the words on an image (JPEG, PNG or HEIC data); nil when the image can't be opened.
    func read(_ image: Data) async -> RecognizedPage?
    /// Draws a page of text as an image, on the device (demo only).
    func renderPage(_ text: String) -> Data?
}

/// What the person gave: a photo they took or picked, or (demo only) the synthetic sample page.
public enum PhotoInput: Sendable, Equatable {
    case photo(Data)
    case sample
}

public enum PhotoError: String, Error, Sendable {
    /// A real photo in a demo: a demo holds synthetic data only (AGENTS.md §2.4).
    case DEMO_ONLY
    /// Report Snap is switched off by Remote Config.
    case DISABLED
    /// This device can't read text from images.
    case NO_READER
    case IMAGE_UNREADABLE
    case NO_TEXT
    case NOTHING_FOUND
    /// No synthetic page for this sample patient.
    case NO_SAMPLE
}

/// The page that was read, for the screen to show (the image stays in memory only).
public struct ReadPage: Sendable, Equatable {
    public let image: Data
    public let page: RecognizedPage
}

/// Text from a photo, with the result of the text pipeline that read it.
public struct PhotoOutcome<T: Sendable & Equatable>: Sendable, Equatable {
    public let page: ReadPage
    public let result: T
}

extension PatientController {
    /// Reads a photo's words on the device, or the synthetic sample page in a demo.
    /// `sampleText` is the synthetic text the demo page shows; nil when the sample has none.
    func readPhotoPage(_ input: PhotoInput, sampleText: () -> String?) async -> Result<ReadPage, PhotoError> {
        guard settings.featureReportSnap else { return .failure(.DISABLED) }
        guard let reader = sharedServices.pageReader else { return .failure(.NO_READER) }
        let image: Data
        switch input {
        case .photo(let data):
            if isDemo { return .failure(.DEMO_ONLY) }
            image = data
        case .sample:
            guard isDemo, let text = sampleText(), let data = reader.renderPage(text) else { return .failure(.NO_SAMPLE) }
            image = data
        }
        guard let page = await reader.read(image) else { return .failure(.IMAGE_UNREADABLE) }
        if page.isEmpty { return .failure(.NO_TEXT) }
        return .success(ReadPage(image: image, page: page))
    }

    /// The synthetic report the demo photographs for Report Snap: its sample patient's first note.
    var sampleReportText: String? {
        guard isDemo, let s = state.sampleId.flatMap(sharedServices.data.sample), let resources = try? resourcesOf(s.bundle) else { return nil }
        return mapFhir(resources, now: today, drugs: sharedServices.data.drugs).notes.first?.text
    }

    /// Report Snap (REC-08): the page's words go through the Pathology Lens like pasted report text, so
    /// every fact quotes words that are on the page. Saved as facts to confirm, from a photo.
    public func readReportPhoto(_ input: PhotoInput, title: String) async -> Result<PhotoOutcome<ImportSummary>, PhotoError> {
        let gen = generation
        let read = await readPhotoPage(input) { sampleReportText }
        guard case .success(let page) = read else { return .failure(read.failure ?? .NOTHING_FOUND) }
        guard gen == generation else { return .failure(.NOTHING_FOUND) }
        switch await readReportText(page.page.text, title: title, document: .REPORT_PHOTO, kind: .PHOTO) {
        case .success(let s): return .success(PhotoOutcome(page: page, result: s))
        case .failure: return .failure(.NOTHING_FOUND)
        }
    }

    /// Results Before the Call (RBC-05): a photo of a paper report. Printed lab lines are read by rules,
    /// the on-device model adds what it copies, and validatePhoto keeps only numbers and sentences
    /// printed in the page's words. Then it is an ordinary delivery (same mapping, diff and trends).
    public func readResultsPhoto(_ input: PhotoInput, name: String) async -> Result<PhotoOutcome<ResultsCheck>, PhotoError> {
        let gen = generation
        let read = await readPhotoPage(input) { state.sampleId.flatMap { SamplePaperReports.texts[$0] } }
        guard case .success(let page) = read else { return .failure(read.failure ?? .NOTHING_FOUND) }
        let words = page.page.text
        let id = "photo-\(Int(sharedServices.random() * 1e12))"
        var reading = validatePhoto(readPrintedReport(words), words: words, today: today, id: id)
        if await sharedServices.device.availability() == .available,
           let reply = try? await sharedServices.device.generate(.reportPhoto, reportPhotoTextPrompt(words)) {
            let model = validatePhoto(RecordsJSON.text(reply), words: words, today: today, id: id)
            // The model's copy is used only when it found more than the rules did on the same words.
            if model.labs + model.sentences > reading.labs + reading.sentences { reading = model }
        }
        await refreshLedger()
        guard gen == generation else { return .failure(.NOTHING_FOUND) }
        if reading.resources.isEmpty { return .failure(.NOTHING_FOUND) }
        let check = await ingestResults(reading.resources, source: .PHOTO, label: name, gen: gen)
        return .success(PhotoOutcome(page: page, result: check))
    }
}

extension Result {
    var failure: Failure? { if case .failure(let e) = self { return e }; return nil }
}
