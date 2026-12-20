package ru.catyq.app

import org.junit.Assert.assertEquals
import org.junit.Test

class ReconciliationTest {
    @Test
    fun missingBalanceIsNotAMatch() {
        assertEquals("Ещё не сверяли", balanceStatus(null, false, false))
        assertEquals("Это первый остаток", balanceStatus(null, false, true))
        assertEquals("Остаток записан", balanceStatus(null, false, false, true))
        assertEquals("Остатки совпадают", balanceStatus(0L, true, false))
    }

    @Test
    fun comparesActualToRecordedBalance() {
        assertEquals("В банке на 500 ₽ меньше", balanceStatus(-50000L, false, false))
        assertEquals("Наличных на 30,05 ₽ больше", balanceStatus(3005L, true, true))
    }
}
