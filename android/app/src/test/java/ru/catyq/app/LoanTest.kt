package ru.catyq.app

import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class LoanTest {
    @Test
    fun remainingBalanceAlreadyIncludesInterest() {
        val rows = installments(17000000, 2900000, LocalDate.parse("2027-01-05"))
        assertEquals(6, rows.size)
        assertEquals(17000000L, rows.sumOf { it.amount })
        assertEquals(LoanDue(LocalDate.parse("2027-06-05"), 2500000), rows.last())
    }

    @Test
    fun shortMonthsAndExactAmounts() {
        val start = LocalDate.parse("2028-01-31")
        assertEquals(listOf(31, 29, 31), installments(300, 100, start).map { it.date.dayOfMonth })
        assertEquals(1L, installments(101, 100, start).last().amount)
        assertEquals(90L, installments(90, 100, start).single().amount)
        assertThrows(IllegalArgumentException::class.java) { installments(100, 0, start) }
        assertThrows(IllegalArgumentException::class.java) { installments(1201, 1, start) }
    }
}
