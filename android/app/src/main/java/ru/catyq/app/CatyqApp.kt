package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.*
import androidx.core.view.WindowCompat
import androidx.datastore.preferences.core.booleanPreferencesKey
import org.json.*

@Composable
internal fun Catyq(vm: Model) {
    val settings by vm.settings.collectAsState()
    fun flag(s: String) = settings[booleanPreferencesKey(s)] == true
    val dark = flag("dark")
    val manga = !flag("classic")
    val private = flag("private")
    val palette = colors(manga, dark)
    val view = LocalView.current
    SideEffect {
        val window = (view.context as? android.app.Activity)?.window
        if (window != null) {
            val bars = WindowCompat.getInsetsController(window, view)
            bars.isAppearanceLightStatusBars = !dark
            bars.isAppearanceLightNavigationBars = !dark
        }
    }
    val data by vm.state.collectAsState()
    val busy by vm.busy.collectAsState()
    val error by vm.error.collectAsState()
    val offline by vm.offline.collectAsState()
    val ready by vm.ready.collectAsState()
    val current = data
    val d = current?.raw
    CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides private) {
        MaterialTheme(colorScheme = palette, typography = appType) {
            Surface(Modifier.fillMaxSize(), color = palette.background) {
                if (!ready) {
                    Box(contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                } else if (d == null || d.optBoolean("setup")) {

                    Welcome(d, vm, error, !flag("hide"))
                } else if (offline) {
                    Column(Modifier.systemBarsPadding().padding(20.dp)) {
                        Heading("Без сети · " + d.text("timestamp"))
                        Line(
                            "Ориентир на " + d.text("today"),
                            if (d.isNull("remaining")) amount(d.optLong("daily"))
                            else amount(d.getLong("remaining")),
                        )
                        Line("Сверх плана", amount(d.optLong("free")))
                        Action("Повторить") { vm.resume() }
                        Action("Выйти") { vm.logout() }
                    }
                } else {

                    BudgetNavigation(current, vm, manga.xor(flag("swap")), busy, error)
                }
            }
        }
    }
}

@Composable
private fun Welcome(d: JSONObject?, vm: Model, error: String, show: Boolean) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val shape = panelShape()
    val frame =
        if (manga)
            Modifier.printShadow(if (c.surface.luminance() < .5f) Color.Black else c.onSurface)
                .border(2.dp, c.onSurface, shape)
        else Modifier.shadow(10.dp, shape)
    Column(
        Modifier.fillMaxSize()
            .systemBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = gutter(), vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Column(
            Modifier.widthIn(max = 500.dp)
                .fillMaxWidth()
                .then(frame)
                .clip(shape)
                .background(c.surface)
        ) {
            Banner(
                manga,
                138.dp,
                image =
                    if (show)
                        sceneDrawable(manga, 0, java.time.LocalDate.now().monthValue % 12 / 3, 1)
                    else null,
            ) {
                Box(Modifier.padding(horizontal = 18.dp)) { Wordmark(if (show) 32 else 40) }
            }
            Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (d == null) {
                    var url by remember { mutableStateOf(vm.url) }
                    var pw by remember { mutableStateOf("") }
                    Heading("Вход в Catyq", size = 25)
                    Field("Адрес сервера", url) { url = it }
                    Field("Пароль", pw, secret = true) { pw = it }
                    Action("Войти") { vm.login(url, pw) }
                    if (vm.url.isNotBlank())
                        TextButton({ vm.resume() }, Modifier.fillMaxWidth()) {
                            Text("Повторить подключение")
                        }
                } else Setup(d, vm)
                if (error.isNotBlank()) Text(error, color = c.error)
            }
        }
    }
}
