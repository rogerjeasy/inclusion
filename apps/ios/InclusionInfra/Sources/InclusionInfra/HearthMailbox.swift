// Hearth (PRV-14): the in-memory circle mailbox for tests. The Firestore mailbox is in Egress.swift,
// where every network call of the iOS app lives (PRV-05).
import Foundation
import InclusionApplication
import InclusionDomain

/// Both "devices" in one process (tests).
public actor MemoryMailbox: CircleMailboxPort {
    private var store: [String: [String: MailItem]] = [:]
    public init() {}
    public func put(circle: String, box: String, id: String, sealed: SealedBox, v: Int, rk: String?, purpose: LedgerPurpose?) async throws {
        store["\(circle)/\(box)", default: [:]][id] = MailItem(id: id, box: sealed, v: v, rk: rk)
    }
    public func get(circle: String, box: String, id: String) async -> MailItem? { store["\(circle)/\(box)"]?[id] }
    public func list(circle: String, box: String, rk: String?) async -> [MailItem] {
        (store["\(circle)/\(box)"] ?? [:]).values.filter { rk == nil || $0.rk == rk }
    }
    public func remove(circle: String, box: String, id: String) async { store["\(circle)/\(box)"]?[id] = nil }
}
