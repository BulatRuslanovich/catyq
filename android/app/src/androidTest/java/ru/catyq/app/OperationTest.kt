package ru.catyq.app

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.TimeUnit
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class OperationTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun repeatOpensADraftAndSelectionOnlyChangesExpenses() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        val dashboard =
            instrumentation.context.assets.open("payday.json").bufferedReader().use {
                JSONObject(it.readText()).put("hour", 23)
            }
        val server = MockWebServer()
        server.start()
        fun reply(body: String) = server.enqueue(MockResponse.Builder().body(body).build())
        fun shown(label: String) {
            ui.waitUntil(20000) { ui.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
        }
        try {
            model.ready.value = true
            ui.setContent { Catyq(model) }
            shown("Войти")
            reply("""{"access":"test","refresh":"renew"}""")
            reply(dashboard.toString())
            ui.runOnIdle { model.login("http://127.0.0.1:" + server.port, "example") }
            shown("Сегодня")
            ui.onNodeWithText("Операции").performClick()
            shown("Кофе")
            ui.onNodeWithContentDescription("Повторить · Кофе").performScrollTo().performClick()
            shown("Сохранить")
            ui.onNodeWithText("Сумма ₽").assert(hasText("150.00"))
            ui.onNodeWithText("Описание").assert(hasText("Кофе"))
            ui.onNodeWithText("Удалить операцию").assertDoesNotExist()
            ui.onNodeWithContentDescription("Закрыть").performScrollTo().performClick()
            ui.waitForIdle()
            ui.onNodeWithText("Выбрать").performScrollTo().performClick()
            ui.onNodeWithText("Кофе").performScrollTo().performClick()
            ui.onNodeWithText("Между счетами").assertIsNotEnabled()
            ui.onNodeWithText("Заправка").performScrollTo().performClick()
            ui.onNodeWithText("Изменить категорию · 2").performScrollTo().performClick()
            shown("Применить")
            ui.onNodeWithText("Категория").performTextReplacement("Быт")
            reply("""{"version":4}""")
            reply(dashboard.put("version", 4).toString())
            ui.onNodeWithText("Применить").performScrollTo().performClick()
            shown("Выбрать")
            repeat(2) { server.takeRequest(5, TimeUnit.SECONDS) }
            val request = server.takeRequest(5, TimeUnit.SECONDS)!!
            assertEquals("/api/v1/categories", request.url.encodedPath)
            val payload = JSONObject(request.body!!.utf8())
            assertEquals(3L, payload.getLong("version"))
            val data = payload.getJSONObject("data")
            assertEquals("Быт", data.getString("category"))
            val ids = data.getJSONArray("ids")
            assertEquals(2, ids.length())
            assertEquals(
                dashboard
                    .list("rows")
                    .filter { it.text("kind") == "expense" }
                    .map { it.text("id") }
                    .toSet(),
                (0 until ids.length()).map { ids.getString(it) }.toSet(),
            )
            ui.onNodeWithText("+").performClick()
            shown("Сохранить")
        } finally {
            server.close()
        }
    }
}
