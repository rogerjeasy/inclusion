package app.inclusion.domain

/** Protected health information. Never leaves the device except as [Sealed] or [DeidentifiedSummary]. */
@JvmInline value class Phi<T>(val value: T)

/** Public data (trial text, bundle bytes). */
@JvmInline value class Public<T>(val value: T)

/** Ciphertext produced by the Vault / brief builder. */
@JvmInline value class Sealed(val bytes: ByteArray)

/** Output of the Deidentifier; the only patient-derived data a JudgeModel may see (with consent). */
@JvmInline value class DeidentifiedSummary(val text: String)
