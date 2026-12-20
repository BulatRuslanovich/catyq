package ru.catyq.app

import android.app.KeyguardManager
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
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
    if (manga && !flag("hide")) Pic(R.drawable.m3, null, Modifier.fillMaxWidth().height(70.dp))
    Section("Стиль приложения")
    Choices(listOf("Классика", "Манга"), if (manga) "Манга" else "Классика") {
        vm.setting("classic", it == "Классика")
        vm.setting("swap", false)
    }
    Line("Тёмная тема", if (flag("dark")) "Вкл" else "Выкл") { vm.setting("dark", !flag("dark")) }
    Line("Маскот") { open("Маскот", obj()) }
    Line("Без движения", if (flag("static")) "Да" else "Нет") {
        vm.setting("static", !flag("static"))
    }
    Line("Скрыть рисунки", if (flag("hide")) "Да" else "Нет") { vm.setting("hide", !flag("hide")) }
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
    Section("Счета")
    Line("Сверить счета и резерв", amount(d.reserve)) { open("Сверка счетов", obj()) }
    accounts.forEachIndexed { i, r ->
        val balance = d.balances.orEmpty().getOrNull(i)?.balance
        Line(r.name, if (balance == null) "Неизвестно" else amount(balance)) {
            open("Счёт", state.edit("accounts", r.id.orEmpty()))
        }
    }
    Line("Добавить счёт") { open("Счёт", obj()) }
    Line("Отчёты") { open("Отчёты", obj()) }
    Line("Шаблон месяца") { open("Шаблон", state.schedules) }
    Line("Правила") { open("Правила", obj()) }
    Line("Сверка месяца") { open("Сверка месяца", state.plan) }
    if (d.undo == null) Line(UNDO, "Нет изменений")
    else Line(UNDO) { open(UNDO, obj("version" to d.version)) }
    Line(BALANCE_HISTORY) { open(BALANCE_HISTORY, obj()) }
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
    Action("Обновить") { vm.resume() }
    Action("Выйти") { vm.logout() }
}
