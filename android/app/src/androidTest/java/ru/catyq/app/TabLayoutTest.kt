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
import androidx.compose.ui.unit.dp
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
            instrumentation.context.assets.open("before.json").bufferedReader().use {
                JSONObject(it.readText())
            }
        val report = ApiContract.dashboard(raw.toString())
        val state = DashboardState(report, raw)
        val model = ViewModelProvider(ui.activity)[Model::class.java]
        val open: Open = { _, _ -> }
        var manga by mutableStateOf(false)
        var dark by mutableStateOf(false)
        var page by mutableIntStateOf(0)
        ui.setContent {
            CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides false) {
                MaterialTheme(colorScheme = colors(manga, dark), typography = appType) {
                    Scaffold(bottomBar = { TabBar(page) { page = it } }) { padding ->
                        Column(Modifier.padding(padding).padding(horizontal = 16.dp)) {
                            DashboardHeader(page, report, model, open) {}
                            key(page, manga, dark) {
                                Screen(page, state, model, manga, open, { page = it }) {}
                            }
                        }
                    }
                }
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
                    // Capture only the synthetic test activity when explicitly requested.
                    if (InstrumentationRegistry.getArguments().getString("captureTabs") == "true") {
                        ui.waitForIdle()
                        val bitmap = ui.onRoot().captureToImage().asAndroidBitmap()
                        val dir = File(instrumentation.targetContext.cacheDir, "test-tabs")
                        dir.mkdirs()
                        File(dir, "$style-$night-$index.png").outputStream().use {
                            check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
                        }
                    }
                }
            }
        }
    }
}
