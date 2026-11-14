// Civil-date arithmetic on ISO dates (YYYY-MM-DD), with no time zones and no clock: a port of
// apps/web/src/domain/engine/dates.ts (days-from-civil). Calendar and DateComponents are
// deliberately not used, so every platform computes the same dates.

/// A proleptic Gregorian calendar date.
public struct CivilDate: Sendable, Hashable {
    public let y: Int
    /// 1–12
    public let m: Int
    /// 1–31
    public let d: Int

    public init(y: Int, m: Int, d: Int) {
        self.y = y
        self.m = m
        self.d = d
    }
}

/// A time window from predicates-1: exactly one of days or months.
public enum TimeWindow: Sendable, Hashable {
    case days(Int)
    case months(Int)
}

func isLeap(_ y: Int) -> Bool {
    (y % 4 == 0 && y % 100 != 0) || y % 400 == 0
}

public func daysInMonth(_ y: Int, _ m: Int) -> Int {
    if m == 2 { return isLeap(y) ? 29 : 28 }
    return m == 4 || m == 6 || m == 9 || m == 11 ? 30 : 31
}

/// Parses a strict ISO date. Returns nil for anything malformed or impossible (2026-02-30).
public func parseIsoDate(_ s: String?) -> CivilDate? {
    guard let s else { return nil }
    let b = Array(s.utf8)
    guard b.count == 10, b[4] == UInt8(ascii: "-"), b[7] == UInt8(ascii: "-"),
          isASCIIDigits(b[0..<4]), isASCIIDigits(b[5..<7]), isASCIIDigits(b[8..<10])
    else { return nil }
    let number = { (r: Range<Int>) -> Int in b[r].reduce(0) { $0 * 10 + Int($1 - 0x30) } }
    let y = number(0..<4)
    let m = number(5..<7)
    let d = number(8..<10)
    guard m >= 1, m <= 12, d >= 1, d <= daysInMonth(y, m) else { return nil }
    return CivilDate(y: y, m: m, d: d)
}

private func pad(_ n: Int, _ width: Int) -> String {
    let s = String(n)
    return s.count >= width ? s : String(repeating: "0", count: width - s.count) + s
}

public func formatIsoDate(_ c: CivilDate) -> String {
    "\(pad(c.y, 4))-\(pad(c.m, 2))-\(pad(c.d, 2))"
}

/// Days since 1970-01-01 (Howard Hinnant's days_from_civil).
public func toEpochDay(_ c: CivilDate) -> Int {
    let y = c.m <= 2 ? c.y - 1 : c.y
    let era = floorDiv(y, 400)
    let yoe = y - era * 400
    let mp = c.m > 2 ? c.m - 3 : c.m + 9
    let doy = floorDiv(153 * mp + 2, 5) + c.d - 1
    let doe = yoe * 365 + floorDiv(yoe, 4) - floorDiv(yoe, 100) + doy
    return era * 146_097 + doe - 719_468
}

public func fromEpochDay(_ z0: Int) -> CivilDate {
    let z = z0 + 719_468
    let era = floorDiv(z, 146_097)
    let doe = z - era * 146_097
    let yoe = floorDiv(doe - floorDiv(doe, 1460) + floorDiv(doe, 36524) - floorDiv(doe, 146_096), 365)
    let doy = doe - (365 * yoe + floorDiv(yoe, 4) - floorDiv(yoe, 100))
    let mp = floorDiv(5 * doy + 2, 153)
    let d = doy - floorDiv(153 * mp + 2, 5) + 1
    let m = mp < 10 ? mp + 3 : mp - 9
    return CivilDate(y: yoe + era * 400 + (m <= 2 ? 1 : 0), m: m, d: d)
}

public func addDays(_ c: CivilDate, _ days: Int) -> CivilDate {
    fromEpochDay(toEpochDay(c) + days)
}

/// Adds calendar months; the day is clamped to the end of a shorter month (Jan 31 + 1 = Feb 28/29).
public func addMonths(_ c: CivilDate, _ months: Int) -> CivilDate {
    let index = c.y * 12 + (c.m - 1) + months
    let y = floorDiv(index, 12)
    let m = index - y * 12 + 1
    return CivilDate(y: y, m: m, d: min(c.d, daysInMonth(y, m)))
}

public func addWindow(_ c: CivilDate, _ w: TimeWindow, sign: Int = 1) -> CivilDate {
    switch w {
    case .days(let n): return addDays(c, sign * n)
    case .months(let n): return addMonths(c, sign * n)
    }
}

public func compareDates(_ a: CivilDate, _ b: CivilDate) -> Int {
    toEpochDay(a) - toEpochDay(b)
}

/// Whole calendar months from `from` to `to` (floor); negative when `to` is earlier.
public func wholeMonthsBetween(_ from: CivilDate, _ to: CivilDate) -> Int {
    if compareDates(to, from) < 0 { return -wholeMonthsBetween(to, from) }
    var months = (to.y - from.y) * 12 + (to.m - from.m)
    if compareDates(addMonths(from, months), to) > 0 { months -= 1 }
    return months
}
