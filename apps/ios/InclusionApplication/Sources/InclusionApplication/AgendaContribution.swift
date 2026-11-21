// One item a feature contributes to the visit agenda (Visit Loop), the shape shared with the web
// (apps/web/src/application/patient/agendaContribution.ts) and Android. Daily Pulse, Results Before
// the Call and Visit Loop all produce it. The copy is a catalog key with its params, never English.
import Foundation

public enum AgendaKind: String, Sendable, Codable { case symptom, result, unknown, door }

public struct AgendaContribution: Sendable, Equatable, Codable {
    /// Stable across runs, so the agenda can remember what was already asked.
    public let id: String
    public let kind: AgendaKind
    /// 0 = for the record, 1 = worth asking, 2 = ask at this visit, 3 = call the care team now.
    public let urgency: Int
    /// A web catalog key (dots), e.g. "inbox.q.labOutside"; natively the key with dots as underscores.
    public let messageKey: String
    public let params: [String: String]
    /// What it came from: a result, a symptom entry, a trial (stays on the device).
    public let sourceRef: String

    public init(id: String, kind: AgendaKind, urgency: Int, messageKey: String, params: [String: String], sourceRef: String) {
        self.id = id
        self.kind = kind
        self.urgency = max(0, min(3, urgency))
        self.messageKey = messageKey
        self.params = params
        self.sourceRef = sourceRef
    }
}
