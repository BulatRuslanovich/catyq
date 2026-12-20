package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.unit.*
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
    val data by vm.state.collectAsState()
    val busy by vm.busy.collectAsState()
    val error by vm.error.collectAsState()
    val offline by vm.offline.collectAsState()
    val ready by vm.ready.collectAsState()
    val current = data
    val d = current?.raw
    CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides private) {
        MaterialTheme(colorScheme = palette, typography = appType) {
            Surface(Modifier.fillMaxSize()) {
                if (!ready) {
                    Box(contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                } else if (d == null || d.optBoolean("setup")) {

                    Welcome(d, vm, error)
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
private fun Welcome(d: JSONObject?, vm: Model, error: String) {
    Column(
        Modifier.systemBarsPadding()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp)
    ) {
        Heading("Catyq", size = 38)
        if (d == null) {
            var url by remember { mutableStateOf(vm.url) }
            var pw by remember { mutableStateOf("") }
            Field("Адрес сервера", url) { url = it }
            Field("Пароль", pw, secret = true) { pw = it }
            Action("Войти") { vm.login(url, pw) }
            if (vm.url.isNotBlank()) Action("Повторить подключение") { vm.resume() }
        } else {

            Setup(d, vm)
        }
        Text(error)
    }
}
