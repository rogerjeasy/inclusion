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
#else
/// No HealthKit on this platform (the packages also build and test on macOS).
public func makeMedicalRecords() -> MedicalRecordsPort? { nil }
#endif
