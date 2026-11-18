import InclusionDomain
@testable import InclusionApplication

/// A vault whose key is unreadable until the device is unlocked.
actor LockableVault: VaultPort {
    let inner = MemoryVault()
    private var readable = false
    private(set) var writes = 0
    func unlock() { readable = true }
    func isReadable() -> Bool { readable }
    func get(_ k: String) async -> JSONValue? { readable ? await inner.get(k) : nil }
    func set(_ k: String, _ v: JSONValue) async { writes += 1; if readable { await inner.set(k, v) } }
    func delete(_ k: String) async { await inner.delete(k) }
    func wipe() async { await inner.wipe() }
}
