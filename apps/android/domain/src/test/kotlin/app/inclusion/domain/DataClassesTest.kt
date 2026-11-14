package app.inclusion.domain

import kotlin.test.Test
import kotlin.test.assertEquals

class DataClassesTest {
    @Test
    fun deidentifiedSummaryWrapsText() {
        assertEquals("F1 age_years=54", DeidentifiedSummary("F1 age_years=54").text)
    }
}
