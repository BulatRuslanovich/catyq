package ru.catyq.app

import android.content.ContentValues
import android.content.Intent
import android.provider.MediaStore
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import java.util.concurrent.TimeUnit
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.SocketEffect
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class WorkflowTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    private fun shown(text: String) {
        ui.waitUntil(20000) { ui.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty() }
    }

    private fun reply(body: String) = MockResponse.Builder().body(body).build()

    private fun interruptedResponse() =
        MockResponse.Builder()
            .body("a truncated response")
            .onResponseBody(SocketEffect.CloseSocket())
            .build()

    @Test
    fun httpConsentIsRequiredAndResetsWhenTheAddressChanges() {
        shown("Войти")
        val address = ui.onNodeWithText("Адрес сервера")
        val consent = ui.onNodeWithText("Разрешить HTTP в локальной сети")
        address.performTextReplacement("http://192.168.1.13:8787")
        consent.assertIsOff()
        ui.onNodeWithText("Войти").performScrollTo().performClick()
        shown("Разрешите HTTP только в доверенной локальной сети")
        consent.performScrollTo().performClick().assertIsOn()
        address.performScrollTo().performTextReplacement("http://192.168.1.13:8800")
        consent.assertIsOff()
        address.performTextReplacement("https://budget.example.org")
        consent.assertDoesNotExist()
    }

    @Test
    fun loginQuickEntryPrivacyAndRevoke() {
        val server = MockWebServer()
        server.start()
        try {
            val assets = InstrumentationRegistry.getInstrumentation().context.assets
            fun fixture(name: String) =
                assets.open("$name.json").bufferedReader().use { it.readText() }
            fun budget(name: String, daily: Int): String {
                // Keep the daily amount visible and suppress the time-dependent reaction request.
                val d =
                    JSONObject(fixture(name))
                        .put("daily", daily)
                        .put("free", 50000)
                        .put("hour", 23)
                        .put("mood", 6)
                d.getJSONObject("day_budget").put("remaining", daily)
                d.getJSONObject("book").getJSONObject("profiles").put("t:Семейный", JSONObject())
                return d.toString()
            }
            val summary = budget("before", 15253)
            server.enqueue(reply("""{"access":"test","refresh":"renew"}"""))
            server.enqueue(reply(summary))
            shown("Войти")
            val model = ViewModelProvider(ui.activity)[Model::class.java]
            ui.onNodeWithText("Адрес сервера")
                .performTextReplacement("http://127.0.0.1:" + server.port)
            ui.onNodeWithText("Пароль").performScrollTo().performTextInput("example")
            ui.onNodeWithText("Войти").performScrollTo().performClick()
            shown(money(15253))
            ui.onNodeWithContentDescription("Приватность").performClick()
            shown("••••")
            ui.onNodeWithText(money(15253)).assertDoesNotExist()
            ui.onNodeWithContentDescription("Приватность").performClick()
            shown(money(15253))
            // Simulate a lost response after receipt of the complete body.
            server.enqueue(interruptedResponse())
            ui.onNodeWithText("+").performClick()
            shown("Сохранить")
            val expense = ApiContract.change(fixture("expense"))
            ui.onNodeWithText("Сумма ₽").performTextInput("35,42")
            ui.onNodeWithText("Дата ГГГГ-ММ-ДД")
                .performScrollTo()
                .performTextReplacement(expense.data.date)
            ui.onNodeWithText("Описание")
                .performScrollTo()
                .performTextReplacement(expense.data.name)
            ui.onNodeWithText("Сохранить").performScrollTo().performClick()
            ui.waitForIdle()
            ui.waitUntil(45000) { !model.busy.value }
            assertEquals(
                "Requests: ${server.requestCount}",
                "Не удалось выполнить запрос. Проверьте сеть и повторите.",
                model.error.value,
            )
            assertEquals(3, server.requestCount)
            server.enqueue(reply(fixture("receipt")))
            val fresh = budget("after", 15000)
            server.enqueue(reply(fresh))
            ui.onNodeWithText("Сохранить").performScrollTo().performClick()
            shown(money(15000))
            repeat(2) { server.takeRequest(5, TimeUnit.SECONDS) }
            val req = server.takeRequest(5, TimeUnit.SECONDS)!!
            val retry = server.takeRequest(5, TimeUnit.SECONDS)!!
            assertEquals("/api/v1/transactions", req.url.encodedPath)
            assertFalse(req.headers["Idempotency-Key"].isNullOrEmpty())
            assertEquals(req.headers["Idempotency-Key"], retry.headers["Idempotency-Key"])
            val original = req.body!!.utf8()
            assertEquals(expense, ApiContract.change(original))
            assertEquals(1, model.state.value!!.dashboard!!.rows!!.size)
            ui.onNodeWithText("Операции").performClick()
            shown(expense.data.name)
            ui.onAllNodesWithText(expense.data.name).assertCountEquals(1)
            ui.onNodeWithText("Сегодня").performClick()
            assertEquals(original, retry.body!!.utf8())
            assertEquals(
                "/api/v1/dashboard",
                server.takeRequest(5, TimeUnit.SECONDS)!!.url.encodedPath,
            )
            val resolver = ui.activity.contentResolver
            val uri =
                resolver.insert(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                    ContentValues().apply {
                        put(MediaStore.MediaColumns.DISPLAY_NAME, "catyq-test.csv")
                        put(MediaStore.MediaColumns.MIME_TYPE, "text/csv")
                    },
                )!!
            val csv = "Дата;Сумма;Описание\n2026-12-01;-1,20;Тест"
            try {
                resolver.openOutputStream(uri)!!.use { it.write(csv.toByteArray()) }
                server.enqueue(reply("""{"id":"job","status":"processing"}"""))
                server.enqueue(
                    reply(
                        """{"status":"ready","account":"t","id":"batch","verified":true,"income":0,"out":120,"rows":[{"id":"row","name":"Тест","amount":-120}]}"""
                    )
                )
                val activity = ui.activity
                ui.runOnUiThread {
                    activity.startActivity(
                        Intent(activity, MainActivity::class.java).apply {
                            action = Intent.ACTION_SEND
                            type = "text/csv"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            addFlags(
                                Intent.FLAG_ACTIVITY_SINGLE_TOP or
                                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                            )
                        }
                    )
                }
                shown("Применить")
                shown("Семейный")
                shown("Строки документа")
                val upload = server.takeRequest(5, TimeUnit.SECONDS)!!
                assertEquals("/api/v1/imports", upload.url.encodedPath)
                assertEquals("t", upload.url.queryParameter("account"))
                assertEquals(csv, upload.body!!.utf8())
                assertEquals(
                    "/api/v1/imports/job",
                    server.takeRequest(5, TimeUnit.SECONDS)!!.url.encodedPath,
                )
                server.enqueue(reply("""{"version":3}"""))
                server.enqueue(
                    reply(
                        JSONObject(fresh)
                            .apply { getJSONObject("day_budget").put("remaining", 14999) }
                            .put("daily", 14999)
                            .put("version", 3)
                            .toString()
                    )
                )
                ui.onNodeWithText("Применить").performScrollTo().performClick()
                shown(money(14999))
                val apply = server.takeRequest(5, TimeUnit.SECONDS)!!
                assertEquals("/api/v1/imports/batch/apply", apply.url.encodedPath)
                val options = JSONObject(apply.body!!.utf8()).getJSONObject("data")
                assertEquals("Семейный", options.getString("profile_name"))
                assertEquals(0, options.getJSONObject("decisions").length())
                assertEquals(
                    "/api/v1/dashboard",
                    server.takeRequest(5, TimeUnit.SECONDS)!!.url.encodedPath,
                )
                assertEquals(9, server.requestCount)
            } finally {
                resolver.delete(uri, null, null)
            }
            val lock = booleanPreferencesKey("lock")
            ui.runOnUiThread { model.setting("lock", true) }
            ui.waitUntil(20000) { model.settings.value[lock] == true }
            try {
                val yesterday = java.time.LocalDate.now().minusDays(1).toString()
                val snapshot =
                    JSONObject(fresh).put("today", yesterday).put("timestamp", yesterday + "T23:59")
                model.vault.save("snapshot", snapshot.toString())
                server.enqueue(interruptedResponse())
                ui.runOnUiThread { model.resume() }
                ui.waitUntil(45000) { !model.busy.value }
                assertTrue(model.error.value, model.offline.value)
                shown("Ориентир на " + yesterday)
                shown("Без сети · " + yesterday + "T23:59")
                ui.onNodeWithText("+").assertDoesNotExist()
                ui.runOnUiThread { model.save("transactions", JSONObject()) }
                assertEquals(10, server.requestCount)
                assertNull(model.vault.load("request"))
            } finally {
                ui.runOnUiThread { model.setting("lock", false) }
                ui.waitUntil(20000) { model.settings.value[lock] == false }
            }
            repeat(2) {
                server.enqueue(
                    MockResponse.Builder().code(401).body("""{"message":"Вход"}""").build()
                )
            }
            ui.activityRule.scenario.recreate()
            shown("Войти")
            ui.onNodeWithText(money(14999)).assertDoesNotExist()
            val vm = ViewModelProvider(ui.activity)[Model::class.java]
            assertNull(vm.vault.load("refresh"))
            assertNull(vm.vault.load("snapshot"))
        } finally {
            server.close()
        }
    }
}
