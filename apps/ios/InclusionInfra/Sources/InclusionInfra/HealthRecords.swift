// Apple Health Records (REC-01): read-only clinical records (FHIR R4) through HealthKit, read on the
// device and mapped like any import; nothing is uploaded. Clinical notes arrive as DocumentReference
// resources, so the Pathology Lens reads them too.
import Foundation
import InclusionApplication

/// What HealthKit hands over, reduced to what the mapper needs: one FHIR resource per record.
struct ClinicalRecordData: Sendable {
    let isR4: Bool
    let data: Data
}

/// The resources as one JSON array: FHIR R4 only (the mapper reads R4; DSTU2 differs in shape),
/// valid UTF-8 JSON objects only, at most `limit`.
func clinicalRecordsJSON(_ records: [ClinicalRecordData], limit: Int = 20_000) -> String {
    let objects = records.lazy.filter(\.isR4).compactMap { r -> String? in
        guard let text = String(data: r.data, encoding: .utf8), let json = try? JSONValue.parse(text), json.objectValue != nil else { return nil }
        return text
    }
    return "[" + objects.prefix(limit).joined(separator: ",") + "]"
}

#if canImport(HealthKit) && os(iOS)
import HealthKit

public final class HealthRecords: MedicalRecordsPort, @unchecked Sendable {
    private let store = HKHealthStore()

    private static let types: [HKClinicalType] = [
        .conditionRecord, .labResultRecord, .medicationRecord, .procedureRecord,
        .allergyRecord, .vitalSignRecord, .clinicalNoteRecord,
    ].compactMap { HKObjectType.clinicalType(forIdentifier: $0) }

    /// Upper bound on resources read in one import, so a huge record can't stall the phone.
    private static let maxResources = 20_000

    public init() {}

    public func status() -> MedicalRecordsStatus {
        HKHealthStore.isHealthDataAvailable() && store.supportsHealthRecords() ? .available : .unavailable
    }

    public func requestAccess() async -> Bool {
        do {
            try await store.requestAuthorization(toShare: [], read: Set(Self.types))
            return true
        } catch {
            return false
        }
    }

    public func read() async throws -> String {
        var out: [ClinicalRecordData] = []
        for type in Self.types {
            let descriptor = HKSampleQueryDescriptor(predicates: [.clinicalRecord(type: type)], sortDescriptors: [])
            for r in try await descriptor.result(for: store) {
                guard let fhir = r.fhirResource else { continue }
                out.append(ClinicalRecordData(isR4: fhir.fhirVersion.fhirRelease == .r4, data: fhir.data))
                if out.count >= Self.maxResources { break }
            }
            if out.count >= Self.maxResources { break }
        }
        return clinicalRecordsJSON(out, limit: Self.maxResources)
    }
}

/// The port for this platform: Apple Health Records.
public func makeMedicalRecords() -> MedicalRecordsPort? { HealthRecords() }

/**
 Results Before the Call (RBC-02): new lab results and clinical notes since the last check. An
 anchored object query per type returns only what HealthKit added after the anchor the vault keeps;
 an observer query wakes the inbox while the app runs. Read on the device, never in a demo (the
 application layer refuses demos before it gets here).
 */
public final class HealthResults: HealthResultsPort, @unchecked Sendable {
    private let store = HKHealthStore()
    private static let types: [HKClinicalType] = [.labResultRecord, .clinicalNoteRecord]
        .compactMap { HKObjectType.clinicalType(forIdentifier: $0) }
    private static let maxResources = 5_000

    public init() {}

    public func changes(since anchor: String?) async -> HealthDelta? {
        guard HKHealthStore.isHealthDataAvailable(), store.supportsHealthRecords() else { return nil }
        let anchors = decodeHealthAnchors(anchor)
        var next: [String: String] = anchors
        var out: [ClinicalRecordData] = []
        for type in Self.types {
            let key = type.identifier
            let previous = anchors[key].flatMap { Data(base64Encoded: $0) }.flatMap {
                try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: $0)
            }
            let descriptor = HKAnchoredObjectQueryDescriptor(predicates: [.clinicalRecord(type: type)], anchor: previous)
            guard let result = try? await descriptor.result(for: store) else { continue }
            for r in result.addedSamples {
                guard let fhir = r.fhirResource else { continue }
                out.append(ClinicalRecordData(isR4: fhir.fhirVersion.fhirRelease == .r4, data: fhir.data))
            }
            if let data = try? NSKeyedArchiver.archivedData(withRootObject: result.newAnchor, requiringSecureCoding: true) {
                next[key] = data.base64EncodedString()
            }
        }
        let resources = (try? JSONValue.parse(clinicalRecordsJSON(out, limit: Self.maxResources)))?.arrayValue ?? []
        return HealthDelta(resources: resources, anchor: encodeHealthAnchors(next))
    }

    public func observe(_ onChange: @escaping @Sendable () -> Void) -> @Sendable () -> Void {
        let queries = Self.types.map { type in
            HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                if error == nil { onChange() }
                done()
            }
        }
        for q in queries { store.execute(q) }
        let store = self.store
        return { for q in queries { store.stop(q) } }
    }

    /// Background delivery (com.apple.developer.healthkit.background-delivery): HealthKit wakes the
    /// app for a new lab result or clinical note while it is closed.
    public func setBackgroundDelivery(_ on: Bool) async -> Bool {
        guard HKHealthStore.isHealthDataAvailable(), store.supportsHealthRecords() else { return false }
        do {
            for type in Self.types {
                if on { try await store.enableBackgroundDelivery(for: type, frequency: .immediate) } else { try await store.disableBackgroundDelivery(for: type) }
            }
            return true
        } catch {
            return false
        }
    }

    /// HealthKit is told the wake is handled only after `onChange` has finished (it must be told, or
    /// it backs off and stops waking the app).
    public func observeInBackground(_ onChange: @escaping @Sendable () async -> Void) -> @Sendable () -> Void {
        let queries = Self.types.map { type in
            HKObserverQuery(sampleType: type, predicate: nil) { _, done, error in
                let finish = ObserverDone(done)
                guard error == nil else { finish.call(); return }
                Task { await onChange(); finish.call() }
            }
        }
        for q in queries { store.execute(q) }
        let store = self.store
        return { for q in queries { store.stop(q) } }
    }
}

/// HealthKit's completion handler, carried into the task that does the work.
private final class ObserverDone: @unchecked Sendable {
    private let done: HKObserverQueryCompletionHandler
    init(_ done: @escaping HKObserverQueryCompletionHandler) { self.done = done }
    func call() { done() }
}

public func makeHealthResults() -> HealthResultsPort? { HealthResults() }
#else
/// No HealthKit on this platform (the packages also build and test on macOS).
public func makeMedicalRecords() -> MedicalRecordsPort? { nil }
public func makeHealthResults() -> HealthResultsPort? { nil }
#endif

/// The vault keeps one opaque anchor string: every clinical type's anchor, as JSON.
func encodeHealthAnchors(_ anchors: [String: String]) -> String? {
    anchors.isEmpty ? nil : RecordsJSONText.text(.object(anchors.mapValues { .string($0) }))
}

func decodeHealthAnchors(_ text: String?) -> [String: String] {
    guard let text, let o = (try? JSONValue.parse(text))?.objectValue else { return [:] }
    return o.compactMapValues(\.stringValue)
}
