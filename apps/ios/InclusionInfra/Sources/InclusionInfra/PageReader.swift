// On-device text recognition for photos (Report Snap REC-08, the Results paper report RBC-05, the
// After-Visit Summary photo): Apple Vision's RecognizeTextRequest, which runs entirely on this device
// (no network, no model download). It sits outside the models, like Android's ML Kit PageReader: the
// on-device model on iOS (Apple's Foundation Models SystemLanguageModel; AILogic.swift) is given text
// only, so the photo's words are recognized here and the text tasks read them. The image is held in memory only and never stored.
// For the demo it also draws a synthetic page (CoreGraphics + CoreText), so a judge can "photograph"
// a sample patient's report with nothing real in it.
import CoreGraphics
import CoreText
import Foundation
import ImageIO
import InclusionApplication
import UniformTypeIdentifiers
import Vision

public struct VisionPageReader: PageReaderPort {
    public init() {}

    public func read(_ image: Data) async -> RecognizedPage? {
        guard let source = CGImageSourceCreateWithData(image as CFData, nil),
              let cg = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
        let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let orientation = (props?[kCGImagePropertyOrientation] as? UInt32).flatMap(CGImagePropertyOrientation.init) ?? .up
        var request = RecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.recognitionLanguages = ["en-US", "fr-FR", "es-ES", "de-DE", "it-IT"].map { Locale.Language(identifier: $0) }
        guard let observations = try? await request.perform(on: cg, orientation: orientation) else { return nil }
        // Reading order: top to bottom (Vision's origin is bottom-left), then left to right.
        let lines = observations
            .sorted { a, b in
                let ya = a.boundingBox.cgRect.midY, yb = b.boundingBox.cgRect.midY
                return abs(ya - yb) > 0.01 ? ya > yb : a.boundingBox.cgRect.minX < b.boundingBox.cgRect.minX
            }
            .compactMap { $0.topCandidates(1).first?.string }
        return RecognizedPage(lines: lines)
    }

    /// A white page with the text in black, as PNG: the synthetic "photo" of the demo.
    public func renderPage(_ text: String) -> Data? { renderTextPage(text) }
}

func renderTextPage(_ text: String, width: Int = 1240) -> Data? {
    let margin = 80.0, fontSize = 30.0
    let font = CTFontCreateWithName("Helvetica" as CFString, fontSize, nil)
    let black = CGColor(red: 0, green: 0, blue: 0, alpha: 1)
    let attributed = NSAttributedString(string: text, attributes: [
        NSAttributedString.Key(kCTFontAttributeName as String): font,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): black,
    ])
    let framesetter = CTFramesetterCreateWithAttributedString(attributed)
    let textWidth = Double(width) - 2 * margin
    let fit = CTFramesetterSuggestFrameSizeWithConstraints(framesetter, CFRange(location: 0, length: 0), nil,
                                                           CGSize(width: textWidth, height: .greatestFiniteMagnitude), nil)
    let height = Int(max(fit.height + 2 * margin, Double(width) * 0.75).rounded(.up))
    guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                              space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return nil }
    ctx.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
    let path = CGPath(rect: CGRect(x: margin, y: margin, width: textWidth, height: Double(height) - 2 * margin), transform: nil)
    CTFrameDraw(CTFramesetterCreateFrame(framesetter, CFRange(location: 0, length: 0), path, nil), ctx)
    guard let image = ctx.makeImage() else { return nil }
    let out = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(out, UTType.png.identifier as CFString, 1, nil) else { return nil }
    CGImageDestinationAddImage(dest, image, nil)
    return CGImageDestinationFinalize(dest) ? out as Data : nil
}
