// Protected health information (PRV-05). Whatever is wrapped in Phi can be read on this device and
// sealed on this device, and nothing else: it has no serializer, its toString() is redacted, and
// the egress module (infra/egress) accepts no Phi at all, so health data can't reach the network
// by accident. The on-device model port and the brief relay (which seals before upload) take Phi.
package app.inclusion.application

class Phi<out T>(@PublishedApi internal val value: T) {
    /** Reads the value for on-device work only (an on-device model, local sealing). */
    inline fun <R> readOnDevice(block: (T) -> R): R = block(value)

    override fun toString(): String = "Phi(redacted)"
    override fun equals(other: Any?): Boolean = other is Phi<*> && other.value == value
    override fun hashCode(): Int = value?.hashCode() ?: 0
}

fun <T> phi(value: T): Phi<T> = Phi(value)
