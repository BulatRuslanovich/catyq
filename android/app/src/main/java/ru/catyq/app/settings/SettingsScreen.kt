package ru.catyq.app

import android.app.KeyguardManager
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import kotlinx.coroutines.*

@Composable
internal fun SettingsScreen(
    state: DashboardState,
    vm: Model,
    open: Open,
    pick: () -> Unit,
    flag: (String) -> Boolean,
) {
    val d = requireNotNull(state.dashboard)
    val book = d.book
    val accounts = book.accounts
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val c = MaterialTheme.colorScheme
    Expandable("Внешний вид") {
        Section("Стиль приложения")
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            for (ink in listOf(false, true)) {
                val active = manga == ink
                Column(
                    Modifier.weight(1f)
                        .clip(controlShape())
                        .border(2.dp, if (active) c.secondary else c.outlineVariant, controlShape())
                        .semantics { selected = active }
                        .clickable {
                            vm.setting("classic", !ink)
                            vm.setting("swap", false)
                        },
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Pic(d.scene(ink, 0), null, Modifier.fillMaxWidth().aspectRatio(1.93f))
                    Text(
                        if (ink) "Манга" else "Классика",
                        Modifier.padding(vertical = 8.dp),
                        fontWeight = FontWeight.SemiBold,
                        color = if (active) c.secondary else c.onSurface,
                    )
                }
            }
        }
        Section("Тема")
        Segments(listOf("Светлая", "Тёмная"), if (flag("dark")) "Тёмная" else "Светлая") {
            vm.setting("dark", it == "Тёмная")
        }
        Section("Маскот")
        Segments(
            listOf("С движением", "Статично", "Скрыть"),
            if (flag("hide")) "Скрыть" else if (flag("static")) "Статично" else "С движением",
        ) {
            vm.setting("static", it == "Статично")
            vm.setting("hide", it == "Скрыть")
        }
        Line("Галерея реакций") { open("Маскот", obj()) }
    }
    Section("Бюджет")
    Line("Отчёты", icon = R.drawable.chart) { open("Отчёты", obj()) }
    Line("Шаблон месяца", icon = R.drawable.settings) { open("Шаблон", state.schedules) }
    Line("Правила", state.book.list("rules").size.toString(), icon = R.drawable.filters) {
        open("Правила", obj())
    }
    Line("Сверка месяца") { open("Сверка месяца", state.plan) }
    Section("История")
    if (d.undo == null) Line(UNDO, "Нет изменений")
    else Line(UNDO) { open(UNDO, obj("version" to d.version)) }
    Line(BALANCE_HISTORY) { open(BALANCE_HISTORY, obj()) }
    Section("Счета и резерв")
    Line("Сверить счета и резерв", amount(d.reserve)) { open("Сверка счетов", obj()) }
    accounts.forEach { account ->
        val balance = d.balances.orEmpty().find { it.id == account.id }?.balance
        Line(
            account.name,
            if (balance == null) "Неизвестно" else amount(balance),
            account.checked?.let { "Сверка · " + dateLabel(it) } ?: "Нет сверки",
            icon = if (account.kind == "saving") R.drawable.savings else R.drawable.wallet,
        ) {
            open("Счёт", state.edit("accounts", account.id))
        }
    }
    Line("Добавить счёт") { open("Счёт", obj()) }
    Section("Устройство")
    Line("Блокировка и офлайн-сводка", if (flag("lock")) "Вкл" else "Выкл") {
        if (!flag("lock") && !vm.app.getSystemService(KeyguardManager::class.java).isDeviceSecure)
            vm.error.value = "Сначала настройте блокировку устройства"
        else {
            vm.setting("lock", !flag("lock"))
            if (flag("lock")) vm.vault.remove("snapshot")
        }
    }
    var requested by rememberSaveable { mutableStateOf("") }
    var denied by rememberSaveable { mutableStateOf(false) }
    val permission =
        androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
        ) { granted ->
            denied = !granted
            if (requested.isNotEmpty()) vm.setting(requested, granted)
            requested = ""
        }
    Section("Напоминания")
    val allowed =
        vm.app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
    for ((key, label) in listOf("bill" to "Предстоящие платежи", "stale" to "Обновление выписки")) {
        Line(label, if (flag(key) && allowed) "Вкл" else "Выкл") {
            if (allowed) vm.setting(key, !flag(key))
            else {
                requested = key
                permission.launch(android.Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }
    Caption(
        "О платежах напомним накануне и в день оплаты около 10 утра по времени бюджета. План обновляется при синхронизации."
    )
    if (denied && !allowed) Caption("Разрешите уведомления в настройках Android.")
    Section("Данные")
    Line("История импорта") { open("История импорта", obj()) }
    val csv =
        androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.CreateDocument("text/csv")
        ) { uri ->
            if (uri != null) vm.export(uri, "csv")
        }
    val json =
        androidx.activity.compose.rememberLauncherForActivityResult(
            androidx.activity.result.contract.ActivityResultContracts.CreateDocument(
                "application/json"
            )
        ) { uri ->
            if (uri != null) vm.export(uri, "json")
        }
    if (!hidden) {
        Line("Выгрузить CSV") { csv.launch("catyq.csv") }
        Line("Выгрузить JSON") { json.launch("catyq.json") }
    }
    TextButton(pick) { Text("Загрузить выписку") }
    Section("Сеанс")
    Action("Обновить") { vm.resume() }
    Action("Выйти") { vm.logout() }
}
