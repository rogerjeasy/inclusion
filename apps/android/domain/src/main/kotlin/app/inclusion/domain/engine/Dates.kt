// Civil-date arithmetic on ISO dates (YYYY-MM-DD), with no time zones and no clock.
// Implemented from first principles (days-from-civil), exactly as dates.ts, so every engine
// computes the same dates.
package app.inclusion.domain.engine

data class CivilDate(val y: Long, val m: Int, val d: Int)

/** A time window from predicates-1: exactly one of days or months. */
sealed interface Window {
    data class Days(val days: Long) : Window
    data class Months(val months: Long) : Window
}

private fun isLeap(y: Long): Boolean = (y % 4 == 0L && y % 100 != 0L) || y % 400 == 0L

fun daysInMonth(y: Long, m: Int): Int =
    when (m) {
        2 -> if (isLeap(y)) 29 else 28
        4, 6, 9, 11 -> 30
        else -> 31
    }

/** Parses a strict ISO date. Returns null for anything malformed or impossible (2026-02-30). */
fun parseIsoDate(s: String?): CivilDate? {
    if (s == null || s.length != 10 || s[4] != '-' || s[7] != '-') return null
    for (i in intArrayOf(0, 1, 2, 3, 5, 6, 8, 9)) if (s[i] !in '0'..'9') return null
    val y = s.substring(0, 4).toLong()
    val m = s.substring(5, 7).toInt()
    val d = s.substring(8, 10).toInt()
    if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null
    return CivilDate(y, m, d)
}

fun isIsoDate(s: String?): Boolean = parseIsoDate(s) != null

fun formatIsoDate(c: CivilDate): String =
    "${c.y.toString().padStart(4, '0')}-${c.m.toString().padStart(2, '0')}-${c.d.toString().padStart(2, '0')}"

/** Days since 1970-01-01 (Howard Hinnant's days_from_civil). */
fun toEpochDay(c: CivilDate): Long {
    val y = if (c.m <= 2) c.y - 1 else c.y
    val era = Math.floorDiv(y, 400L)
    val yoe = y - era * 400
    val mp = if (c.m > 2) c.m - 3 else c.m + 9
    val doy = (153 * mp + 2) / 5 + c.d - 1
    val doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
    return era * 146097 + doe - 719468
}

fun fromEpochDay(z0: Long): CivilDate {
    val z = z0 + 719468
    val era = Math.floorDiv(z, 146097L)
    val doe = z - era * 146097
    val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
    val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
    val mp = (5 * doy + 2) / 153
    val d = (doy - (153 * mp + 2) / 5 + 1).toInt()
    val m = (if (mp < 10) mp + 3 else mp - 9).toInt()
    return CivilDate(yoe + era * 400 + (if (m <= 2) 1 else 0), m, d)
}

fun addDays(c: CivilDate, days: Long): CivilDate = fromEpochDay(toEpochDay(c) + days)

/** Adds calendar months; the day is clamped to the end of a shorter month (Jan 31 + 1 = Feb 28/29). */
fun addMonths(c: CivilDate, months: Long): CivilDate {
    val index = c.y * 12 + (c.m - 1) + months
    val y = Math.floorDiv(index, 12L)
    val m = (index - y * 12 + 1).toInt()
    return CivilDate(y, m, minOf(c.d, daysInMonth(y, m)))
}

fun addWindow(c: CivilDate, w: Window, sign: Int = 1): CivilDate =
    when (w) {
        is Window.Days -> addDays(c, sign * w.days)
        is Window.Months -> addMonths(c, sign * w.months)
    }

/** Negative, zero or positive as [a] is before, on or after [b] (the difference in days). */
fun compareDates(a: CivilDate, b: CivilDate): Long = toEpochDay(a) - toEpochDay(b)

/** Whole calendar months from [from] to [to] (floor); negative when [to] is earlier. */
fun wholeMonthsBetween(from: CivilDate, to: CivilDate): Long {
    if (compareDates(to, from) < 0) return -wholeMonthsBetween(to, from)
    var months = (to.y - from.y) * 12 + (to.m - from.m)
    if (compareDates(addMonths(from, months), to) > 0) months -= 1
    return months
}
