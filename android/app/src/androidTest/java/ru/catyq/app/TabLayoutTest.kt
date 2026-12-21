package ru.catyq.app

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.json.JSONObject
import org.junit.Rule
import org.junit.Test

class TabLayoutTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun allTabsStayReachableInBothStylesAndThemes() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val raw =
            instrumentation.context.assets.open("payday.json").bufferedReader().use {
                JSONObject(it.readText())
            }
        val report = ApiContract.dashboard(raw.toString())
        val state = DashboardState(report, raw)
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        val open: Open = { _, _ -> }
        var manga by mutableStateOf(false)
        var dark by mutableStateOf(false)
        var hidden by mutableStateOf(false)
        var day by mutableStateOf("")
        var page by mutableIntStateOf(0)
        ui.setContent {
            CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides hidden) {
                MaterialTheme(colorScheme = colors(manga, dark), typography = appType) {
                    Scaffold(bottomBar = { TabBar(page) { page = it } }) { padding ->
                        Column(Modifier.padding(padding)) {
                            DashboardHeader(page, report, model, open) {}
                            key(page, manga, dark) {
                                Screen(
                                    page,
                                    state,
                                    model,
                                    manga,
                                    open,
                                    { page = it },
                                    day,
                                    {
                                        day = it
                                        page = 2
                                    },
                                ) {}
                            }
                        }
                    }
                }
            }
        }

        // Only capture this synthetic activity when explicitly requested.
        fun capture(name: String) {
            if (InstrumentationRegistry.getArguments().getString("captureTabs") != "true") return
            ui.waitForIdle()
            val bitmap = ui.onRoot().captureToImage().asAndroidBitmap()
            val dir = File(instrumentation.targetContext.cacheDir, "test-tabs")
            dir.mkdirs()
            File(dir, "$manga-$dark-$name.png").outputStream().use {
                check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
        }

        val tab = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Tab)
        for (style in listOf(false, true)) {
            for (night in listOf(false, true)) {
                ui.runOnIdle {
                    manga = style
                    dark = night
                }
                for ((index, title) in
                    listOf("Сегодня", "Операции", "План", "Цели", "Ещё").withIndex()) {
                    val button = ui.onNode(tab and hasText(title))
                    button.assertIsDisplayed().performClick()
                    button.assertIsSelected()
                    capture(index.toString())
                    when (index) {
                        0 -> {
                            val accounts = ui.onNodeWithText("На текущих счетах")
                            accounts.performScrollTo().performClick()
                            ui.onNodeWithText("Сверить счета").assertExists()
                            accounts.performClick()
                            ui.onNodeWithText("Накопления").performScrollTo().performClick()
                            ui.onNodeWithText("Переведено").performScrollTo()
                            ui.onNodeWithText("В резерве").assertIsDisplayed()
                            capture("month")
                            ui.onNodeWithContentDescription("23 декабря", substring = true)
                                .performScrollTo()
                                .performClick()
                            ui.onNodeWithText("Стипендия").assertExists()
                            ui.onNodeWithText("Квартплата").assertDoesNotExist()
                            ui.onNodeWithText("Весь месяц", substring = true)
                                .performScrollTo()
                                .performClick()
                            ui.onNodeWithText("Квартплата").assertExists()
                        }
                        1 -> {
                            ui.onNodeWithContentDescription("Фильтры")
                                .performScrollTo()
                                .performClick()
                            ui.onNodeWithText("Проверить").performScrollTo().performClick()
                            ui.onNodeWithText("Кофе").assertDoesNotExist()
                        }
                        3 -> {
                            ui.onNodeWithText("Год").performScrollTo().performClick()
                            ui.onNodeWithText("Ноябрь 2027").assertExists()
                            ui.onNodeWithText("3 мес.").performClick()
                            ui.onNodeWithText("Февраль 2027").assertExists()
                            ui.onNodeWithContentDescription("Месяц прогноза")
                                .performSemanticsAction(
                                    androidx.compose.ui.semantics.SemanticsActions.SetProgress
                                ) {
                                    it(1f)
                                }
                            ui.onNodeWithText("Декабрь 2026").assertExists()
                            ui.runOnIdle { hidden = true }
                            ui.onNodeWithContentDescription("Месяц прогноза").assertDoesNotExist()
                            ui.onNodeWithText(money(report.capital)).assertDoesNotExist()
                            ui.runOnIdle { hidden = false }
                        }
                        4 -> {
                            ui.onNodeWithText("Внешний вид").performScrollTo().performClick()
                            ui.onNodeWithText("Стиль приложения").assertExists()
                            ui.onNodeWithText(if (style) "Манга" else "Классика").assertIsSelected()
                            capture("appearance")
                        }
                    }
                }
            }
        }
    }
}
