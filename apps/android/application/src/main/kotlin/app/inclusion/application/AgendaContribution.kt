// One item a feature contributes to the visit agenda (Visit Loop), mirroring
// apps/web/src/application/patient/agendaContribution.ts. Daily Pulse, Results Before the Call and
// Visit Loop all produce this shape. The copy is a catalog key (web form, "inbox.q.term"; the UI
// flattens it to the string resource "inbox_q_term") with its params: no English here.
package app.inclusion.application

enum class AgendaKind { symptom, result, unknown, door }

data class AgendaContribution(
    /** Stable across runs, so the agenda can remember what was already asked. */
    val id: String,
    val kind: AgendaKind,
    /** 0 = for the record, 1 = worth asking, 2 = ask at this visit, 3 = call the care team now. */
    val urgency: Int,
    val messageKey: String,
    val params: Map<String, String>,
    /** What it came from (opaque to the agenda; stays on the device). */
    val sourceRef: String,
) {
    init {
        require(urgency in 0..3) { "urgency must be 0-3" }
    }

    /** The Android string resource name for [messageKey]. */
    val resourceName: String get() = messageKey.replace('.', '_').replace('-', '_')
}
