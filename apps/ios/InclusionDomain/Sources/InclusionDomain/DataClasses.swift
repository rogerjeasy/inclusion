/// Protected health information. Never leaves the device except as `Sealed` or `DeidentifiedSummary`.
/// It deliberately does not conform to `EgressPayload`, so the egress module cannot accept it.
public struct Phi<T: Sendable>: Sendable { public let value: T; public init(_ value: T) { self.value = value } }

/// What the egress module (PRV-05) is allowed to send: public data, ciphertext, the de-identified
/// summary (with consent) and content-free counters. Nothing else can cross the network.
public protocol EgressPayload: Sendable {}

/// Public data (trial text, bundle bytes).
public struct Public<T: Sendable>: EgressPayload { public let value: T; public init(_ value: T) { self.value = value } }

/// Ciphertext produced by the Vault / brief builder.
public struct Sealed: EgressPayload { public let bytes: [UInt8]; public init(_ bytes: [UInt8]) { self.bytes = bytes } }

/// One line of the de-identified summary: `F{n} {name}={value}`.
public struct SummaryLine: Sendable, Equatable {
    /// `F{n}`: what the judge cites.
    public let label: String
    public let factId: String
    /// The value shown is UNKNOWN; citing this line makes a verdict UNKNOWN.
    public let unknown: Bool
    public let text: String
}

/// Output of the Deidentifier (`summarize` in Engine/Summary.swift, its only constructor outside
/// this module); the only patient-derived data a JudgeModel may see (with consent).
public struct DeidentifiedSummary: EgressPayload, Equatable {
    public let text: String
    public let lines: [SummaryLine]

    init(lines: [SummaryLine]) {
        self.lines = lines
        self.text = lines.map(\.text).joined(separator: "\n")
    }

    /// A summary with text only and no citable lines.
    init(_ text: String) {
        self.text = text
        self.lines = []
    }
}
