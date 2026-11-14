// A recognizer for strict JSON (RFC 8259, what JavaScript's JSON.parse accepts). The judge
// validator runs it before kotlinx.serialization, whose parser also accepts unquoted literals
// such as `[abc]` or `[01]`, so the Kotlin validator rejects exactly what judge.ts rejects.
// Iterative, so deeply nested input cannot overflow the stack.
package app.inclusion.domain.engine

private class JsonScanner(private val s: String) {
    var i = 0

    val atEnd: Boolean get() = i >= s.length

    fun peek(): Char? = if (i < s.length) s[i] else null

    fun skipSpace() {
        while (i < s.length && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) i++
    }

    fun take(c: Char): Boolean {
        if (peek() != c) return false
        i++
        return true
    }

    fun string(): Boolean {
        if (!take('"')) return false
        while (i < s.length) {
            val c = s[i++]
            when {
                c == '"' -> return true
                c < ' ' -> return false
                c == '\\' -> {
                    val e = peek() ?: return false
                    i++
                    if (e == 'u') {
                        repeat(4) { if (!hex(peek())) return false else i++ }
                    } else if (e !in "\"\\/bfnrt") {
                        return false
                    }
                }
            }
        }
        return false
    }

    private fun hex(c: Char?): Boolean = c != null && (c in '0'..'9' || c in 'a'..'f' || c in 'A'..'F')

    private fun digits(): Boolean {
        val start = i
        while (i < s.length && s[i] in '0'..'9') i++
        return i > start
    }

    fun number(): Boolean {
        take('-')
        if (!take('0') && (peek() == null || peek() !in '1'..'9' || !digits())) return false
        if (take('.') && !digits()) return false
        if (take('e') || take('E')) {
            if (!take('+')) take('-')
            if (!digits()) return false
        }
        return true
    }

    fun literal(word: String): Boolean {
        if (!s.startsWith(word, i)) return false
        i += word.length
        return true
    }

    /** `"key" :` inside an object, leaving the scanner at the value. */
    fun member(): Boolean {
        if (!string()) return false
        skipSpace()
        if (!take(':')) return false
        skipSpace()
        return true
    }
}

/** True when [text] is exactly one JSON value, optionally surrounded by JSON whitespace. */
internal fun isStrictJson(text: String): Boolean {
    val sc = JsonScanner(text)
    val open = ArrayDeque<Char>() // '[' or '{' for every container still open
    sc.skipSpace()
    while (true) {
        // Expect a value.
        when (sc.peek()) {
            '{' -> {
                sc.take('{')
                sc.skipSpace()
                if (!sc.take('}')) {
                    if (!sc.member()) return false
                    open.addLast('{')
                    continue
                }
            }
            '[' -> {
                sc.take('[')
                sc.skipSpace()
                if (!sc.take(']')) {
                    open.addLast('[')
                    continue
                }
            }
            '"' -> if (!sc.string()) return false
            't' -> if (!sc.literal("true")) return false
            'f' -> if (!sc.literal("false")) return false
            'n' -> if (!sc.literal("null")) return false
            null -> return false
            else -> if (!sc.number()) return false
        }
        // A value is complete: close containers until one wants another element.
        while (true) {
            sc.skipSpace()
            val top = open.lastOrNull() ?: return sc.atEnd
            if (sc.take(',')) {
                sc.skipSpace()
                if (top == '{' && !sc.member()) return false
                break
            }
            if (!sc.take(if (top == '[') ']' else '}')) return false
            open.removeLast()
        }
    }
}
