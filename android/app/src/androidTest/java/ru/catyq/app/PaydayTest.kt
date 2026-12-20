package ru.catyq.app

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class PaydayTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    @Test
    fun remainingAndPrivacy() {
        val assets = InstrumentationRegistry.getInstrumentation().context.assets
        val raw = assets.open("payday.json").bufferedReader().use { it.readText() }
        val report = ApiContract.dashboard(raw)
        val q = requireNotNull(report.dayBudget)
        assertEquals(112512L, q.limit)
        assertEquals(65000L, q.spent)
        assertEquals(47512L, q.remaining)
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        ui.waitUntil(20000) { model.ready.value }
        ui.runOnIdle {
            model.setting("static", true)
            // This fixture represents a live dashboard even if an earlier mock server has stopped.
            model.offline.value = false
            model.state.value = DashboardState(report, JSONObject(raw))
        }
        fun shown(label: String) {
            ui.waitUntil(20000) { ui.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty() }
        }
        shown(money(q.remaining))
        shown("Потрачено " + money(q.spent) + " из " + money(q.limit))
        fun capture(name: String) {
            if (InstrumentationRegistry.getArguments().getString("screens") != "true") return
            ui.waitForIdle()
            ui.runOnUiThread {
                val view = ui.activity.window.decorView
                val image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
                view.draw(Canvas(image))
                ui.activity.openFileOutput(name + ".png", 0).use {
                    image.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
            }
        }
        capture("payday")
        val calculation =
            ui.onNode(
                hasText("Осталось на сегодня") and hasText(money(q.remaining)) and hasClickAction()
            )
        val click =
            calculation
                .fetchSemanticsNode()
                .config[androidx.compose.ui.semantics.SemanticsActions.OnClick]
        assertEquals("Как посчитано", click.label)
        calculation.performClick()
        shown("На начало дня")
        ui.onNodeWithText("Дневной лимит").performScrollTo().assertIsDisplayed()
        androidx.test.espresso.Espresso.pressBack()
        ui.waitForIdle()
        ui.onNodeWithContentDescription("Приватность").performClick()
        shown("••••")
        ui.onNodeWithText(money(q.remaining)).assertDoesNotExist()
        ui.onNodeWithText("58%", substring = true).assertDoesNotExist()
        ui.onNodeWithContentDescription("Приватность").performClick()
        shown(money(q.remaining))
        for (k in listOf("dark", "classic")) {
            ui.runOnIdle { model.setting(k, true) }
            ui.waitUntil(10000) {
                model.settings.value[
                        androidx.datastore.preferences.core.booleanPreferencesKey(k)] == true
            }
            capture(k)
        }
        ui.runOnIdle { for (k in listOf("static", "dark", "classic")) model.setting(k, false) }
    }
}
