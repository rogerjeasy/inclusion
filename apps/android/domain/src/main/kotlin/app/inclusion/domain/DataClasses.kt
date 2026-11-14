package app.inclusion.domain

/** Protected health information. Never leaves the device except as [Sealed] or [DeidentifiedSummary]. */
@JvmInline value class Phi<T>(val value: T)

/** Public data (trial text, bundle bytes). */
@JvmInline value class Public<T>(val value: T)

/** Ciphertext produced by the Vault / brief builder. */
@JvmInline value class Sealed(val bytes: ByteArray)

/** One line of the de-identified summary: `F{n} {name}={value}`. */
data class SummaryLine(
    /** `F{n}`: what the judge cites. */
    val label: String,
    val factId: String,
    /** The value shown is UNKNOWN; citing this line makes a verdict UNKNOWN. */
    val unknown: Boolean,
    val text: String,
)

/**
 * Output of the Deidentifier (`summarize` in engine/Summary.kt, its only constructor outside this
 * module); the only patient-derived data a JudgeModel may see (with consent).
 */
class DeidentifiedSummary internal constructor(
    val text: String,
    val lines: List<SummaryLine> = emptyList(),
) {
    override fun equals(other: Any?): Boolean =
        other is DeidentifiedSummary && other.text == text && other.lines == lines

    override fun hashCode(): Int = 31 * text.hashCode() + lines.hashCode()

    override fun toString(): String = "DeidentifiedSummary(${lines.size} lines)"
}
