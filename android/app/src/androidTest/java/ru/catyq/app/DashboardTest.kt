package ru.catyq.app

import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class DashboardTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun budgetIsVisibleAndForecastExpandsInBothStyles() {
        // Match MainActivity's privacy protection in the standalone test activity.
        ui.runOnUiThread { ui.activity.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE) }
        val assets = InstrumentationRegistry.getInstrumentation().context.assets
        val raw = assets.open("before.json").bufferedReader().use { JSONObject(it.readText()) }
        raw.put("hour", 14)
            .put("mood", 0)
            .put("salary", "2027-01-04")
            .put("total", 14685000)
            .put("capital", 9600000)
            .put("card", 5085000)
            .put("reserve", 8000000)
            .put(
                "goals",
                JSONArray()
                    .put(
                        obj(
                            "id" to "loan",
                            "name" to "На кредит",
                            "amount" to 7000000,
                            "balance" to 5000000,
                        )
                    ),
            )
        raw.getJSONObject("day_budget")
            .put("remaining", 125000)
            .put("spent", 75000)
            .put("limit", 200000)
            .put("usage", 38)
            .put("days", 16)
            .put("pending", 3560000)
            .put("balance", 3125000)
            .put(
                "events",
                JSONArray().apply {
                    listOf("Автокредит", "Коммунальные услуги", "Интернет и связь")
                        .forEachIndexed { index, name ->
                            put(
                                obj(
                                    "id" to "test$index",
                                    "date" to "2026-12-${21+index}",
                                    "name" to name,
                                    "amount" to listOf(-3000000, -500000, -60000)[index],
                                )
                            )
                        }
                },
            )
        val normal = ApiContract.dashboard(raw.toString())
        val shortage =
            normal.copy(
                hour = 23,
                mood = 4,
                card = 520000,
                total = 10120000,
                dayBudget =
                    normal.dayBudget!!.copy(
                        limit = 0,
                        spent = 0,
                        usage = 0,
                        remaining = 0,
                        guide = 0,
                        balance = -1440000,
                        risk = ApiContract.Shortage("2026-12-21", 880000),
                    ),
            )
        var dark by mutableStateOf(false)
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        var manga by mutableStateOf(false)
        var privateMode by mutableStateOf(false)
        var opened = ""
        val open: Open = { s, _ -> opened = s }
        ui.setContent {
            val d = if (dark) shortage else normal
            val state = DashboardState(d, raw)
            CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides privateMode) {
                MaterialTheme(colorScheme = colors(manga, dark), typography = appType) {
                    Scaffold(bottomBar = { TabBar(0) {} }) { padding ->
                        Column(Modifier.padding(padding).padding(horizontal = 16.dp)) {
                            DashboardHeader(0, d, model, open) {}
                            key(manga, dark) { Screen(0, state, model, manga, open, {}) {} }
                        }
                    }
                }
            }
        }
        for (style in listOf(false, true)) {
            ui.runOnIdle {
                manga = style
                dark = false
            }
            ui.onNodeWithText(money(125000)).assertIsDisplayed()
            ui.onNodeWithText("До зарплаты 16 дней").assertIsDisplayed()
            for ((label, value) in
                listOf(
                    "На картах" to 5085000L,
                    "На накопительных" to 9600000L,
                    "Резерв на кредит" to 5000000L,
                    "Обязательные платежи" to 3560000L,
                    "Доступно до зарплаты" to 3125000L,
                )) {
                ui.onNode(hasText(label) and hasText(money(value))).assertIsDisplayed()
            }
            ui.onNodeWithText("Резерв на кредит").performClick()
            assertEquals("Мой резерв", opened)
            ui.runOnIdle { privateMode = true }
            ui.onNodeWithText(money(125000)).assertDoesNotExist()
            ui.onNodeWithText(money(5085000)).assertDoesNotExist()
            ui.onNodeWithText(money(5000000)).assertDoesNotExist()
            ui.onNodeWithText(money(3125000)).assertDoesNotExist()
            ui.runOnIdle { privateMode = false }
            ui.onNodeWithText("До зарплаты").performScrollTo().performClick()
            ui.onNodeWithText("По дням").performScrollTo().performClick()
            assertEquals("По дням", opened)
            ui.onNodeWithText("До зарплаты").performScrollTo().performClick()
            ui.onNodeWithText(money(125000)).performScrollTo().performClick()
            assertEquals("Расчёт", opened)
            ui.runOnIdle { dark = true }
            ui.onNodeWithText("21 декабря не хватит " + money(880000)).assertIsDisplayed()
            ui.onNodeWithText("Проверить платежи").performClick()
            assertEquals("По дням", opened)
            ui.runOnIdle { privateMode = true }
            ui.onNodeWithText("Проверить платежи").assertDoesNotExist()
            ui.runOnIdle { privateMode = false }
        }
    }
}
