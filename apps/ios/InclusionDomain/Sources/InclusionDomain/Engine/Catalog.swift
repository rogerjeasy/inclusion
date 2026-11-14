// The facts-onc-1 catalog, generated from the shared JSON Schema (Generated/FactsOnc1.swift).

public enum FactCatalog {
    /// Every fact, in summary-line order (by `n`).
    public static let ordered: [FactDef] = factsOnc1.sorted { $0.n < $1.n }

    private static let byId: [String: FactDef] = Dictionary(
        ordered.map { ($0.id, $0) }, uniquingKeysWith: { _, last in last })

    public static func def(_ id: String) -> FactDef? {
        byId[id]
    }

    /// The closure of a set fact's members under `implies`, in schema order.
    public static func expandSet(_ id: String, _ members: [String]) -> [String] {
        guard let def = byId[id] else { return members }
        var out = Set<String>()
        var stack = members
        while let m = stack.popLast() {
            if !out.insert(m).inserted { continue }
            stack.append(contentsOf: def.implies[m] ?? [])
        }
        return def.domain.filter { out.contains($0) }
    }

    /// Therapy classes whose start also resets the last-chemotherapy date (Door Check).
    public static func isChemotherapyClass(_ member: String) -> Bool {
        expandSet("prior_therapy_classes", [member]).contains("CHEMOTHERAPY")
    }
}
