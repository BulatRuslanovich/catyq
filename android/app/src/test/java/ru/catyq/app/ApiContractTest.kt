package ru.catyq.app

import org.junit.Assert.*
import org.junit.Test

class ApiContractTest {
    private fun fixture(name: String) =
        javaClass.getResourceAsStream("/$name.json")!!.bufferedReader().use { it.readText() }

    @Test
    fun oneExpenseChangesTheBudgetInKopecks() {
        assertTrue(ApiContract.dashboard(fixture("setup")).setup)
        val before = ApiContract.dashboard(fixture("before"))
        val after = ApiContract.dashboard(fixture("after"))
        val expense = ApiContract.change(fixture("expense"))
        assertEquals(7692L,before.daily)
        assertEquals(7419L,after.daily)
        assertEquals(7419L,after.dayBudget!!.remaining)
        assertEquals(96458L,after.card)
        assertEquals(80000L,after.free)
        assertEquals(before.version, expense.version)
        assertEquals(expense.data, after.rows!!.single().copy(id = null))
        assertEquals(before.actual!! - expense.data.amount, after.actual!!)
        assertEquals(after.version, ApiContract.receipt(fixture("receipt")).version)
        assertEquals(after.version, ApiContract.status(fixture("receipt")).version)
        assertNull(ApiContract.status(fixture("pending")).version)
        assertEquals("Idempotency-Key", ApiContract.error(fixture("conflict")).field)
    }

    @Test
    fun incompleteResponsesCannotConfirmWritesOrReplaceTheBudget() {
        assertThrows(IllegalArgumentException::class.java) { ApiContract.status("{}") }
        assertThrows(IllegalArgumentException::class.java) { ApiContract.receipt(fixture("pending")) }
        for (field in listOf("version", "daily", "rows", "amount")) {
            val broken = fixture("after").replace("\"$field\":", "\"missing\":")
            assertThrows(IllegalArgumentException::class.java) { ApiContract.dashboard(broken) }
        }
    }
}
