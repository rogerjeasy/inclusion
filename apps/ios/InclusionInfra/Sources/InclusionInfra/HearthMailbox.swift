// Hearth capability mailboxes (PRV-14) on iOS: circles/{128-bit id}/{box}/{doc} = { ct, iv, v,
// updatedAt, expireAt, rk? } on Firestore (ciphertext only, ledgered before it leaves), and an
// in-memory mailbox for tests.
import FirebaseFirestore
import Foundation
import InclusionApplication
import InclusionDomain

public final class FirestoreMailbox: CircleMailboxPort, @unchecked Sendable {
    private let db: Firestore
    private let ledger: any LedgerPort
    public init(db: Firestore, ledger: any LedgerPort) { self.db = db; self.ledger = ledger }

    private func col(_ c: String, _ b: String) -> CollectionReference { db.collection("circles").document(c).collection(b) }

    public func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?) async throws {
        let purpose: LedgerPurpose = box == "hearthPair" ? .HEARTH_PAIRING : box == "hearthInbox" ? .HEARTH_RELAY_REQUEST : .HEARTH_SYNC
        await ledger.append(NewLedgerEntry(host: "firestore.googleapis.com", purpose: purpose, bytesOut: sealed.ct.count + sealed.iv.count,
                                           bytesIn: 0, dataClass: .ENCRYPTED, carriesPatientData: box != "hearthPair"))
        let ttl = Double(HearthEnvelope.boxTtlHours[box] ?? 1) * 3600 - 60
        var doc: [String: Any] = ["ct": sealed.ct, "iv": sealed.iv, "v": v, "updatedAt": FieldValue.serverTimestamp(),
                                  "expireAt": Timestamp(date: Date().addingTimeInterval(ttl))]
        if let rk { doc["rk"] = rk }
        try await col(circle, box).document(id).setData(doc)
    }

    private func item(_ id: String, _ d: [String: Any]?) -> MailItem? {
        guard let ct = d?["ct"] as? Data, let iv = d?["iv"] as? Data, let v = d?["v"] as? Int else { return nil }
        return MailItem(id: id, box: SealedBox(ct: ct, iv: iv), v: v, rk: d?["rk"] as? String)
    }

    public func get(circle: String, box: String, id: String) async -> MailItem? {
        guard let s = try? await col(circle, box).document(id).getDocument() else { return nil }
        return item(s.documentID, s.data())
    }

    public func list(circle: String, box: String, rk: String?) async -> [MailItem] {
        let q: Query = rk.map { col(circle, box).whereField("rk", isEqualTo: $0) } ?? col(circle, box)
        guard let s = try? await q.getDocuments() else { return [] }
        return s.documents.compactMap { item($0.documentID, $0.data()) }
    }

    public func remove(circle: String, box: String, id: String) async {
        try? await col(circle, box).document(id).delete()
    }
}

/// Both "devices" in one process (tests).
public actor MemoryMailbox: CircleMailboxPort {
    private var store: [String: [String: MailItem]] = [:]
    public init() {}
    public func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?) async throws {
        store["\(circle)/\(box)", default: [:]][id] = MailItem(id: id, box: sealed, v: v, rk: rk)
    }
    public func get(circle: String, box: String, id: String) async -> MailItem? { store["\(circle)/\(box)"]?[id] }
    public func list(circle: String, box: String, rk: String?) async -> [MailItem] {
        (store["\(circle)/\(box)"] ?? [:]).values.filter { rk == nil || $0.rk == rk }
    }
    public func remove(circle: String, box: String, id: String) async { store["\(circle)/\(box)"]?[id] = nil }
}
