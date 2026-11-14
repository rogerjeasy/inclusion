import Testing
@testable import InclusionDomain

private func d(_ s: String) -> CivilDate {
    guard let p = parseIsoDate(s) else {
        Issue.record("bad test date \(s)")
        return CivilDate(y: 1970, m: 1, d: 1)
    }
    return p
}

@Suite struct DatesTests {
    @Test func parsesOnlyRealCalendarDates() {
        #expect(parseIsoDate("2026-11-20") == CivilDate(y: 2026, m: 11, d: 20))
        #expect(parseIsoDate("2028-02-29") != nil)
        for bad in [
            "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "26-11-20", "2026-11-20T00:00", "", "2026-11-2٠",
            "２０２６-11-20", "2026-11-20\n",
        ] {
            #expect(parseIsoDate(bad) == nil, "\(bad)")
        }
        #expect(parseIsoDate(nil) == nil)
    }

    @Test func roundTripsEveryDayAcrossFourCenturies() {
        var z = toEpochDay(d("1900-01-01"))
        let last = toEpochDay(d("2300-12-31"))
        var failures = 0
        while z <= last {
            if toEpochDay(fromEpochDay(z)) != z { failures += 1 }
            z += 1
        }
        #expect(failures == 0)
        #expect(toEpochDay(d("1970-01-01")) == 0)
        #expect(toEpochDay(d("2000-03-01")) == 11017)
        #expect(formatIsoDate(fromEpochDay(-1)) == "1969-12-31")
    }

    @Test func addsDaysAcrossMonthYearAndLeapDayBoundaries() {
        #expect(formatIsoDate(addDays(d("2026-11-05"), 28)) == "2026-12-03")
        #expect(formatIsoDate(addDays(d("2026-12-31"), 1)) == "2027-01-01")
        #expect(formatIsoDate(addDays(d("2028-02-28"), 1)) == "2028-02-29")
        #expect(formatIsoDate(addDays(d("2026-03-01"), -1)) == "2026-02-28")
    }

    @Test func addsCalendarMonthsClampingToTheEndOfAShorterMonth() {
        #expect(formatIsoDate(addMonths(d("2026-01-31"), 1)) == "2026-02-28")
        #expect(formatIsoDate(addMonths(d("2028-01-31"), 1)) == "2028-02-29")
        #expect(formatIsoDate(addMonths(d("2026-08-31"), -6)) == "2026-02-28")
        #expect(formatIsoDate(addMonths(d("2026-11-20"), 14)) == "2028-01-20")
        #expect(formatIsoDate(addMonths(d("0000-01-15"), -1)) == "00-1-12-15")  // JavaScript padStart on "-1"
    }

    @Test func countsWholeMonthsRoundingDown() {
        #expect(wholeMonthsBetween(d("2026-10-02"), d("2026-11-20")) == 1)
        #expect(wholeMonthsBetween(d("2026-10-21"), d("2026-11-20")) == 0)
        #expect(wholeMonthsBetween(d("2026-01-31"), d("2026-02-28")) == 1)
        #expect(wholeMonthsBetween(d("2024-03-12"), d("2026-11-20")) == 32)
        #expect(wholeMonthsBetween(d("2026-11-20"), d("2026-10-02")) == -1)
    }
}
