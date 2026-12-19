package ru.catyq.app

import org.junit.Assert.*
import org.junit.Test

class MoneyTest {
    @Test
    fun exact() {
        assertEquals(30989L, parse("309,89"))
        assertEquals(9011L, parse("90.11"))
        assertEquals("542,30 ₽", money(54230))
    }

    @Test(expected = ArithmeticException::class)
    fun rejectFractions() {
        parse("1.234")
    }
}
