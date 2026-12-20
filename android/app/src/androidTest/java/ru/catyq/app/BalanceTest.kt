package ru.catyq.app

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Only run against the temporary server forwarded by the browser integration test. */
class BalanceTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    /** Starts a new process after Chromium has reconciled the card. */
    @Test
    fun restoredBudget() {
        val args = InstrumentationRegistry.getArguments()
        assumeTrue(args.containsKey("restoredDaily"))
        val expected = args.getString("restoredDaily")!!.toLong()
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        ui.waitUntil(45000) { model.ready.value && !model.busy.value }
        val fresh = requireNotNull(model.state.value?.dashboard)
        assertFalse(model.offline.value)
        assertEquals(40200L, fresh.card)
        assertEquals(8100000L, fresh.reserve)
        assertEquals(expected, fresh.dayBudget!!.remaining)
        ui.onNode(hasText("Осталось на сегодня") and hasText(money(expected))).assertIsDisplayed()
    }

    @Test
    fun sharedBudget() {
        val args = InstrumentationRegistry.getArguments()
        assumeTrue(args.containsKey("budgetPort"))
        val port = args.getString("budgetPort")!!.toInt()
        require(port in 1024..65535 && port != 8787)
        fun shown(label: String) {
            ui.waitUntil(45000) { ui.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
        }
        shown("Войти")
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        ui.onNodeWithText("Адрес сервера").performTextReplacement("http://127.0.0.1:$port")
        ui.onNodeWithText("Пароль").performTextInput(args.getString("budgetPassword")!!)
        ui.onNodeWithText("Войти").performClick()
        shown(money(args.getString("daily")!!.toLong()))
        val d = model.state.value!!.dashboard!!
        assertEquals(args.getString("daily")!!.toLong(), d.dayBudget!!.remaining)
        assertEquals(50200L, d.card)
        assertEquals(10100200L, d.total)
        assertEquals(1500200L, d.available)
        assertEquals(2300200L, d.forecast)
        assertEquals(540200L, d.free)
        assertEquals(args.getString("salary"), d.salary)
        assertEquals(args.getString("untilPay")!!.toLong(), d.salaryDaily)
        val purchase =
            obj(
                "date" to d.today,
                "account" to d.book.accounts.first().id,
                "name" to "Кофе",
                "amount" to -15000L,
                "kind" to "expense",
                "category" to "Быт",
                "after_check" to true,
            )
        ui.runOnIdle { model.save("transactions", purchase) }
        ui.waitUntil(45000) {
            !model.busy.value && model.state.value?.dashboard?.dayBudget?.spent == 15000L
        }
        val spent = model.state.value!!.dashboard!!
        assertEquals(35200L, spent.card)
        assertEquals(d.dayBudget.limit, spent.dayBudget!!.limit)
        val id = spent.rows!!.single().id!!
        ui.runOnIdle { model.removeTransaction(id) {} }
        ui.waitUntil(45000) {
            !model.busy.value && model.state.value?.dashboard?.dayBudget?.spent == 0L
        }
        val restored = model.state.value!!.dashboard!!
        assertEquals(d.card, restored.card)
        assertEquals(d.dayBudget, restored.dayBudget)
        ui.onNodeWithText("Ещё").performClick()
        ui.onNodeWithText("Сверить счета и резерв").performScrollTo().performClick()
        shown("Оставить в резерве ₽")
        ui.onNodeWithText("Оставить в резерве ₽").performScrollTo().performTextReplacement("81000")
        // Wait until the IME has released the bottom of the sheet before tapping the preview.
        androidx.test.espresso.Espresso.closeSoftKeyboard()
        ui.waitForIdle()
        ui.onNodeWithText("81000").assertExists()
        ui.onNodeWithText("Проверить расчёт").performScrollTo().assertIsDisplayed().performClick()
        shown("Сохранить")
        ui.onNodeWithText("Сохранить").performScrollTo().performClick()
        ui.waitUntil(45000) { model.state.value?.dashboard?.reserve == 8100000L }
        assertEquals(2200200L, model.state.value!!.dashboard!!.forecast)
    }
}
