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
        assertEquals(7692L, before.daily)
        assertEquals(7419L, after.daily)
        assertEquals(7419L, after.dayBudget!!.remaining)
        assertEquals(96458L, after.card)
        assertEquals(80000L, after.free)
        assertEquals(before.version, expense.version)
        assertEquals(expense.data, after.rows!!.single().copy(id = null))
        assertEquals(before.actual!! - expense.data.amount, after.actual!!)
        assertEquals(after.version, ApiContract.receipt(fixture("receipt")).version)
        assertEquals(after.version, ApiContract.status(fixture("receipt")).version)
        assertNull(ApiContract.status(fixture("pending")).version)
        assertEquals("Idempotency-Key", ApiContract.error(fixture("conflict")).field)
    }

    @Test
    fun dayStatusUsesTheActualShortageAndTomorrowsLimit() {
        val q = requireNotNull(ApiContract.dashboard(fixture("payday")).dayBudget)
        val risk = ApiContract.Shortage("2026-12-22", 500L)
        assertEquals("В пределах бюджета", q.copy(risk = risk).dayStatus(null).label)
        val over =
            q.copy(limit = 132374, spent = 185500, over = 53126, remaining = 0, tomorrow = 128579)
        val status = over.dayStatus(risk.copy(date = "2027-01-04"))
        assertEquals("Лимит перераспределён", status.label)
        assertEquals("Лимит на завтра — ${money(128579)} (−${money(3795)})", status.tomorrow)
        assertEquals(risk, over.dayStatus(risk).gap)
        assertNull(over.dayStatus(risk).tomorrow)
        assertNull(over.copy(tomorrow = null).dayStatus(null).tomorrow)
        assertTrue(over.copy(tomorrow = 0).dayStatus(null).tomorrow!!.contains("0 ₽"))
    }

    @Test
    fun loanHintShowsProgressAndHandlesAnUnsetTarget() {
        val raw = fixture("after")
        assertNull(ApiContract.dashboard(raw).loanHint)
        val withHint = raw.replaceFirst("{", "{\"loan_hint\":${fixture("loan-hint")},")
        val hint = requireNotNull(ApiContract.dashboard(withHint).loanHint)
        assertEquals("На досрочный взнос собрано 75%", hint.summary())
        assertEquals(2500000L, hint.target - hint.saved)
        assertTrue(
            hint.copy(saved = hint.target, percent = 100).summary().contains("цель достигнута")
        )
        val unset = hint.copy(target = 0, percent = null)
        assertEquals("На досрочный взнос отложено ${money(hint.saved)}", unset.summary())
        assertThrows(IllegalArgumentException::class.java) { hint.copy(percent = 101) }
        assertThrows(IllegalArgumentException::class.java) { hint.copy(target = 0) }
    }

    @Test
    fun mascotShowsTheTransferCeilingAndHandlesMultipleAccounts() {
        val raw = fixture("payday")
        assertNull(ApiContract.dashboard(raw).cardHint)
        val withHint = raw.replaceFirst("{", "{\"card_hint\":${fixture("card-hint")},")
        val hint = requireNotNull(ApiContract.dashboard(withHint).cardHint)
        val accounts =
            listOf(
                ApiContract.Account("a", "Карта", kind = "card"),
                ApiContract.Account("b", "Вклад", kind = "saving"),
                ApiContract.Account("c", "Кошелёк", kind = "cash"),
            )
        assertEquals(
            "На карте 350 ₽. С накопительного можно перевести до ${money(1200000)}, сохранив резерв.",
            hint.summary(accounts),
        )
        val multiple = accounts + accounts.take(2).map { it.copy(id = it.id + "2") }
        assertTrue(
            hint
                .copy(card = 0)
                .summary(multiple)
                .startsWith("На картах 0 ₽. С накопительных счетов")
        )
        assertThrows(IllegalArgumentException::class.java) { hint.copy(available = 0) }
    }

    @Test
    fun mascotDistinguishesPaydaySurplusAndShortfall() {
        val raw = fixture("payday")
        assertNull(ApiContract.dashboard(raw).paydayHint)
        val withHint = raw.replaceFirst("{", "{\"payday_hint\":${fixture("payday-hint")},")
        val hint = requireNotNull(ApiContract.dashboard(withHint).paydayHint)
        assertEquals(100000L, hint.average)
        assertEquals("При таком темпе к зарплате останется ${money(342000)}", hint.summary())
        assertTrue(hint.copy(remaining = 0).summary().contains("не останется"))
        assertTrue(hint.copy(remaining = -12300).summary().contains("не хватит 123 ₽"))
        assertThrows(IllegalArgumentException::class.java) { hint.copy(average = 0) }
    }

    @Test
    fun mascotComparesCategorySpendingInBothDirections() {
        val raw = fixture("after")
        assertNull(ApiContract.dashboard(raw).categoryHint)
        val withHint = raw.replaceFirst("{", "{\"category_hint\":${fixture("category-hint")},")
        val hint = requireNotNull(ApiContract.dashboard(withHint).categoryHint)
        assertEquals("«Продукты» — на 18% больше обычного", hint.summary())
        assertEquals("«Продукты» — на 25% меньше обычного", hint.copy(percent = -25).summary())
        assertThrows(IllegalArgumentException::class.java) { hint.copy(average = 0) }
    }

    @Test
    fun balanceHistoryPreservesBothSidesAndUnknownOpeningValues() {
        val history = ApiContract.balanceHistory(fixture("balance-history"))
        assertNull(history.next)
        assertEquals(4L, history.items.first().version)
        val transfer = history.items[2].amounts
        assertEquals(2, transfer.size)
        assertEquals(0L, transfer.sumOf { it.to!! - it.from!! })
        assertNull(history.items.last().amounts[1].from)
        assertEquals(0L, history.items.last().amounts.first().from)
    }

    @Test
    fun undoPreviewMatchesTheDisplayedRevision() {
        assertNull(ApiContract.dashboard(fixture("before")).undo)
        val info = requireNotNull(ApiContract.dashboard(fixture("after")).undo)
        assertEquals("Test shop", info.operation?.name)
        assertEquals(96458L, info.amounts.single().from)
        assertEquals(100000L, info.amounts.single().to)
    }

    @Test
    fun loanReserveUsesRemainingFundsOnly() {
        val budget = ApiContract.dashboard(fixture("payday"))
        assertEquals(0L, budget.copy(goals = emptyList()).loanReserve)
        val goals =
            listOf(
                ApiContract.Goal("loan", " На КРЕДИТ ", 5_000_000, 8_000_000),
                ApiContract.Goal("buffer", "Финансовая подушка", 3_000_000, 3_000_000),
            )
        assertEquals(5_000_000L, budget.copy(goals = goals).loanReserve)
    }

    @Test
    fun paymentAlarmsAdvanceAcrossNewYear() {
        val today = java.time.LocalDate.parse("2026-12-31")
        val dates = setOf(today.plusDays(1), today.plusDays(5))
        assertEquals(today, nextReminder(dates, today, null))
        assertEquals(today.plusDays(1), nextReminder(dates, today, today.toString()))
        assertEquals(today.plusDays(4), nextReminder(dates, today.plusDays(2), null))
        assertNull(nextReminder(dates, today.plusDays(6), null))
    }

    @Test
    fun comparisonMatchesDailyKopecks() {
        val d = ApiContract.comparison(fixture("comparison"))
        assertEquals(493500L, d.selected.gross)
        assertEquals(12, d.history.size)
        assertEquals(21600000L, d.history.last().total)
        assertEquals(196000L, d.selected.merchants.first().amount)
        assertEquals(-5000L, d.selected.daily[17])
        assertThrows(IllegalArgumentException::class.java) {
            ApiContract.comparison(fixture("comparison").replace("493500", "493501"))
        }
    }

    @Test
    fun incompleteResponsesCannotConfirmWritesOrReplaceTheBudget() {
        assertThrows(IllegalArgumentException::class.java) { ApiContract.status("{}") }
        assertThrows(IllegalArgumentException::class.java) {
            ApiContract.receipt(fixture("pending"))
        }
        for (field in listOf("version", "daily", "rows", "amount")) {
            val broken = fixture("after").replace("\"$field\":", "\"missing\":")
            assertThrows(IllegalArgumentException::class.java) { ApiContract.dashboard(broken) }
        }
    }
}
