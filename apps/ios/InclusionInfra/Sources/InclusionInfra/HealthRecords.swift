// Apple Health Records (REC-01): read-only clinical records (FHIR R4) through HealthKit, read on the
// device and mapped like any import; nothing is uploaded. Clinical notes arrive as DocumentReference
// resources, so the Pathology Lens reads them too.
import Foundation
import InclusionApplication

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
        var out: [String] = []
        for type in Self.types {
            let descriptor = HKSampleQueryDescriptor(predicates: [.clinicalRecord(type: type)], sortDescriptors: [])
            let records = try await descriptor.result(for: store)
            for r in records {
                // FHIR R4 only: the mapper reads R4 resources (DSTU2 differs in shape).
                guard let fhir = r.fhirResource, fhir.fhirVersion.fhirRelease == .r4,
                      let json = String(data: fhir.data, encoding: .utf8) else { continue }
                out.append(json)
                if out.count >= Self.maxResources { break }
            }
            if out.count >= Self.maxResources { break }
        }
        return "[" + out.joined(separator: ",") + "]"
    }
}

/// The port for this platform: Apple Health Records.
public func makeMedicalRecords() -> MedicalRecordsPort? { HealthRecords() }
#else
/// No HealthKit on this platform (the packages also build and test on macOS).
public func makeMedicalRecords() -> MedicalRecordsPort? { nil }
#endif
