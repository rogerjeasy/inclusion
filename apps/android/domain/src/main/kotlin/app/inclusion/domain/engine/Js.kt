// The few JavaScript number and string semantics the engine relies on, reproduced exactly so the
// Kotlin engine matches the TypeScript reference (dates, rounding, ordering, token estimates).
package app.inclusion.domain.engine

import kotlin.math.floor

/** Number.MAX_SAFE_INTEGER. */
internal const val MAX_SAFE_INTEGER: Double = 9007199254740991.0

/** JS Math.round: the nearest integer, ties toward +infinity. */
internal fun jsRound(x: Double): Double {
    if (!x.isFinite()) return x
    val f = floor(x)
    return if (x - f >= 0.5) f + 1.0 else f
}

/** JS Number.isInteger. */
internal fun isInteger(x: Double): Boolean = x.isFinite() && floor(x) == x

/** A whole number small enough to convert to Long exactly (all predicates-1 windows are). */
internal fun safeLong(v: RawValue): Long? {
    if (v !is RawValue.Num || !isInteger(v.value) || kotlin.math.abs(v.value) > MAX_SAFE_INTEGER) return null
    return v.value.toLong()
}

/** The sign of a JS comparator result (`a - b`), treating -0 like 0. */
internal fun signOf(d: Double): Int = if (d < 0) -1 else if (d > 0) 1 else 0

/** Ordinal (UTF-16 code-unit) comparison, identical on every platform. Never locale collation. */
fun compareText(a: String, b: String): Int = a.compareTo(b).coerceIn(-1, 1)

/** UTF-8 byte length as TextEncoder computes it (a lone surrogate encodes as U+FFFD, 3 bytes). */
internal fun utf8Length(s: String): Int {
    var bytes = 0
    var i = 0
    while (i < s.length) {
        val c = s[i]
        when {
            c.code < 0x80 -> bytes += 1
            c.code < 0x800 -> bytes += 2
            c.isHighSurrogate() && i + 1 < s.length && s[i + 1].isLowSurrogate() -> {
                bytes += 4
                i += 1
            }
            else -> bytes += 3
        }
        i += 1
    }
    return bytes
}

/** JS WhiteSpace and LineTerminator: what String.prototype.trim and the regex `\s` match. */
internal fun isJsWhitespace(c: Char): Boolean =
    when (c) {
        '\t', '\n', '\u000B', '\u000C', '\r', ' ', ' ', ' ', ' ', ' ',
        ' ', ' ', '　', '﻿' -> true
        else -> c in ' '..' '
    }

/** JS String.prototype.trim. */
internal fun jsTrim(s: String): String = s.trim(::isJsWhitespace)
