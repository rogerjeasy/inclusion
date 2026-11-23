// Photo inputs (Report Snap, the Results paper report, the After-Visit Summary): take a photo with the
// camera or choose one with PhotosPicker (no photo-library permission: the picker runs out of process),
// or, in a demo, "photograph" a synthetic page drawn on this device. The image is handed to the
// application layer, read on the device and shown here from memory only; it is never saved or sent.
import InclusionApplication
import PhotosUI
import SwiftUI
import UIKit

struct PhotoCapture: View {
    let isDemo: Bool
    let busy: Bool
    /// The page that was last read, to show with the words recognized on it.
    let page: ReadPage?
    let onRead: (PhotoInput) -> Void
    @State private var item: PhotosPickerItem?
    @State private var cameraOpen = false
    @State private var unreadable = false

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if isDemo {
                Muted(t("iosPhoto_sampleHint"))
                Button { onRead(.sample) } label: { Label(t("iosPhoto_sample"), systemImage: "doc.viewfinder") }
                    .buttonStyle(.borderedProminent).disabled(busy).tapTarget()
            } else {
                ButtonRow {
                    if UIImagePickerController.isSourceTypeAvailable(.camera) {
                        Button { cameraOpen = true } label: { Label(t("iosPhoto_camera"), systemImage: "camera") }
                            .buttonStyle(.borderedProminent).disabled(busy).tapTarget()
                    }
                    PhotosPicker(selection: $item, matching: .images) { Label(t("iosPhoto_library"), systemImage: "photo.on.rectangle") }
                        .buttonStyle(.bordered).disabled(busy).tapTarget()
                }
            }
            Muted(t("iosPhoto_private"))
            if busy {
                HStack(spacing: 8) { ProgressView(); Text(t("iosPhoto_reading")) }.accessibilityElement(children: .combine)
            }
            if unreadable { Banner(text: t("iosPhoto_errors_IMAGE_UNREADABLE"), tone: .error) }
            if let page, let image = UIImage(data: page.image) {
                Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 280)
                    .clipShape(RoundedRectangle(cornerRadius: 8)).overlay(RoundedRectangle(cornerRadius: 8).stroke(.quaternary))
                    .accessibilityLabel(t("iosPhoto_pageAlt"))
                DisclosureGroup(t("iosPhoto_wordsTitle")) {
                    Text(page.page.text).font(.footnote.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .onChange(of: item) { _, picked in
            guard let picked else { return }
            Task {
                let data = try? await picked.loadTransferable(type: Data.self)
                item = nil
                unreadable = data == nil
                if let data { onRead(.photo(data)) }
            }
        }
        .fullScreenCover(isPresented: $cameraOpen) {
            CameraPicker { data in
                cameraOpen = false
                if let data { onRead(.photo(data)) }
            }.ignoresSafeArea()
        }
    }
}

/// The photo-input failure, in plain words with what to do next.
func photoMessage(_ e: PhotoError) -> String { t("iosPhoto_errors_\(e.rawValue)") }

/// The system camera. The photo comes back as JPEG data in memory; it is not added to the library.
struct CameraPicker: UIViewControllerRepresentable {
    let done: (Data?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(done: done) }

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = .camera
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let done: (Data?) -> Void
        init(done: @escaping (Data?) -> Void) { self.done = done }

        func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            done((info[.originalImage] as? UIImage)?.jpegData(compressionQuality: 0.9))
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { done(nil) }
    }
}

// MARK: - Report Snap on the Records screen

struct SnapState { var busy = false; var page: ReadPage?; var error: PhotoError? }

/// Report Snap (REC-08): a report photo through the Pathology Lens; facts land as "to confirm".
struct ReportSnapCard: View {
    @Environment(PatientController.self) private var patient
    @Binding var state: SnapState
    let imported: (ImportSummary) -> Void

    var body: some View {
        Card(title: t("iosPhoto_snapTitle")) {
            Muted(t("iosPhoto_snapBody"))
            PhotoCapture(isDemo: patient.isDemo, busy: state.busy, page: state.page) { input in
                state = SnapState(busy: true)
                Task {
                    switch await patient.readReportPhoto(input, title: t("iosPhoto_snapTitle")) {
                    case .success(let out): state = SnapState(page: out.page); imported(out.result)
                    case .failure(let e): state = SnapState(error: e)
                    }
                }
            }
            if let e = state.error { Banner(text: photoMessage(e), tone: .error) }
        }
    }
}
