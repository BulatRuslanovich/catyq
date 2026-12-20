package ru.catyq.app

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class AnalyticsTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    private fun shown(text: String) {
        ui.waitUntil(20000) { ui.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
    }

    @Test
    fun quickSetupAndComparison() {
        val assets = InstrumentationRegistry.getInstrumentation().context.assets
        fun fixture(name: String) = assets.open("$name.json").bufferedReader().use { it.readText() }
        val server = MockWebServer()
        server.start()
        try {
            fun reply(s: String) = server.enqueue(MockResponse.Builder().body(s).build())
            reply("""{"access":"test","refresh":"renew"}""")
            reply(fixture("setup"))
            reply(fixture("after"))
            reply(fixture("receipt"))
            reply(JSONObject(fixture("after")).put("mood", 6).put("hour", 23).toString())
            reply(fixture("comparison"))
            shown("Войти")
            ui.onNodeWithText("Адрес сервера")
                .performTextReplacement("http://127.0.0.1:" + server.port)
            ui.onNodeWithText("Пароль").performTextInput("example")
            ui.onNodeWithText("Войти").performClick()
            shown("Сколько денег сейчас?")
            ui.onNodeWithText("Основная карта ₽").performTextInput("1200,50")
            ui.onNodeWithText("Накопительный счёт ₽").performTextInput("80000")
            ui.onNodeWithText("Оставить в резерве ₽").performTextInput("50000")
            ui.onNodeWithText("Рассчитать лимит").performScrollTo().performClick()
            shown("Создать бюджет")
            ui.onNodeWithText("Создать бюджет").performScrollTo().performClick()
            shown("Ещё")
            ui.onNodeWithText("Как вести бюджет").performScrollTo().performClick()
            shown("Мой резерв")
            ui.onNodeWithText("Как учесть покупки по карте?").performScrollTo().assertIsDisplayed()
            ui.onNodeWithText("Мой резерв").performScrollTo().performClick()
            shown("Весь резерв ₽")
            ui.onNodeWithText("Весь резерв ₽").performScrollTo().performTextReplacement("50000")
            ui.onNodeWithText("Финансовая подушка").performScrollTo().performClick()
            ui.onNodeWithText("На цель ₽").performScrollTo().performTextInput("30000")
            ui.onNodeWithText(money(2000000)).performScrollTo().assertIsDisplayed()
            androidx.test.espresso.Espresso.closeSoftKeyboard()
            ui.waitForIdle()
            androidx.test.espresso.Espresso.pressBack()
            ui.waitForIdle()
            ui.onNodeWithText("Ещё").performClick()
            ui.onNodeWithText("Отчёты").performScrollTo().performClick()
            shown("Динамика расходов")
            ui.onNodeWithText("По дням").performScrollTo().performClick()
            ui.onNodeWithText("Календарь").performScrollTo().performClick()
            ui.onNodeWithContentDescription("5 число · " + money(120000))
                .performScrollTo()
                .performClick()
            shown("5 число · с учётом возвратов")
            ui.onNodeWithText("Куда ушли деньги").performScrollTo().assertIsDisplayed()
            ui.onNodeWithText("Места покупок").performScrollTo().assertIsDisplayed()
            ui.onNodeWithText("Динамика капитала").performScrollTo().assertIsDisplayed()
            ui.onNodeWithText("Сохранить отчёт за месяц").performScrollTo().assertIsDisplayed()
            repeat(2) { server.takeRequest() }
            val preview = JSONObject(server.takeRequest().body!!.utf8()).getJSONObject("data")
            val created = JSONObject(server.takeRequest().body!!.utf8()).getJSONObject("data")
            assertEquals(2, created.getJSONArray("accounts").length())
            assertEquals("save", created.getString("reserve_account"))
            assertEquals(5000000, created.getInt("reserve"))
            assertEquals(
                8000000,
                created.getJSONArray("accounts").getJSONObject(1).getInt("opening"),
            )
            assertEquals(
                120050,
                created.getJSONArray("accounts").getJSONObject(0).getInt("opening"),
            )
            assertEquals(preview.toString(), created.toString())
            server.takeRequest()
            assertEquals("/api/v1/reports/comparison", server.takeRequest().url.encodedPath)
        } finally {
            server.close()
        }
    }
}
