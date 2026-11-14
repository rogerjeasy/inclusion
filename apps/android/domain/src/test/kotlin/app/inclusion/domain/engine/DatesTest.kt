package app.inclusion.domain.engine

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull

class DatesTest {
    private fun d(s: String): CivilDate = assertNotNull(parseIsoDate(s), "bad test date $s")

    @Test
    fun parsesOnlyRealCalendarDates() {
        assertEquals(CivilDate(2026, 11, 20), parseIsoDate("2026-11-20"))
        assertNotNull(parseIsoDate("2028-02-29"))
        for (bad in listOf(
            "2026-02-29", "2026-13-01", "2026-00-10", "2026-04-31", "26-11-20", "2026-11-20T00:00", "",
            "2026-11-20\n", "２０２６-11-20", "2026/11/20", null,
        )) {
            assertNull(parseIsoDate(bad), "accepted $bad")
        }
    }

    @Test
    fun roundTripsEveryDayAcrossFourCenturies() {
        for (z in toEpochDay(d("1900-01-01"))..toEpochDay(d("2300-12-31"))) {
            assertEquals(z, toEpochDay(fromEpochDay(z)))
        }
        assertEquals(0, toEpochDay(d("1970-01-01")))
        assertEquals(11017, toEpochDay(d("2000-03-01")))
    }

    @Test
    fun addsDaysAcrossMonthYearAndLeapDayBoundaries() {
        assertEquals("2026-12-03", formatIsoDate(addDays(d("2026-11-05"), 28)))
        assertEquals("2027-01-01", formatIsoDate(addDays(d("2026-12-31"), 1)))
        assertEquals("2028-02-29", formatIsoDate(addDays(d("2028-02-28"), 1)))
        assertEquals("2026-02-28", formatIsoDate(addDays(d("2026-03-01"), -1)))
    }

    @Test
    fun addsCalendarMonthsClampingToTheEndOfAShorterMonth() {
        assertEquals("2026-02-28", formatIsoDate(addMonths(d("2026-01-31"), 1)))
        assertEquals("2028-02-29", formatIsoDate(addMonths(d("2028-01-31"), 1)))
        assertEquals("2026-02-28", formatIsoDate(addMonths(d("2026-08-31"), -6)))
        assertEquals("2028-01-20", formatIsoDate(addMonths(d("2026-11-20"), 14)))
        assertEquals("2025-12-20", formatIsoDate(addWindow(d("2026-11-20"), Window.Months(11), -1)))
    }

    @Test
    fun countsWholeMonthsRoundingDown() {
        assertEquals(1, wholeMonthsBetween(d("2026-10-02"), d("2026-11-20")))
        assertEquals(0, wholeMonthsBetween(d("2026-10-21"), d("2026-11-20")))
        assertEquals(1, wholeMonthsBetween(d("2026-01-31"), d("2026-02-28")))
        assertEquals(32, wholeMonthsBetween(d("2024-03-12"), d("2026-11-20")))
        assertEquals(-1, wholeMonthsBetween(d("2026-11-20"), d("2026-10-02")))
    }
}
