package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.unit.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import org.json.*

@Composable
internal fun SheetForm.Notifications() {
    val alerts = dashboard.getJSONArray("alerts")
    val bills = dashboard.list("upcoming").filter { it.getInt("days") <= 3 }
    Section("Ближайшие платежи")
    if (bills.isEmpty()) Caption("На сегодня и ближайшие три дня платежей нет.")
    for (bill in bills) {
        val date = bill.text("date")
        val whenDue =
            when (bill.getInt("days")) {
                0 -> "Сегодня"
                1 -> "Завтра"
                else -> dateLabel(date)
            }
        Line(bill.text("name"), amount(bill.getLong("left")), whenDue) {
            vm.visit(date.take(7), bill.text("id"), open)
        }
    }
    if (alerts.length() > 0) Section("Другие уведомления")
    for (i in 0 until alerts.length()) Line(alerts.getString(i))
}

@Composable
internal fun SheetForm.Rules() {
    book.list("rules").forEach { Line(it.text("name"), it.text("category")) }
    TextEntry("name", "Описание содержит")
    TextEntry("category", "Категория")
    SaveAction("rules") {
        require(value("name").isNotBlank() && value("category").isNotBlank())
        obj("name" to value("name"), "category" to value("category"))
    }
}

@Composable
internal fun SheetForm.Gallery() {
    var season by remember { mutableStateOf("Зима") }
    var time by remember { mutableStateOf("День") }
    val seasons = listOf("Зима", "Весна", "Лето", "Осень")
    val times = listOf("Утро", "День", "Вечер", "Ночь")
    Caption("Демонстрация")
    Line("Персонаж", if (art) "Манга" else "Классика") {
        vm.setting("swap", !(vm.settings.value[booleanPreferencesKey("swap")] ?: false))
    }
    Choices(seasons, season) { season = it }
    Choices(times, time) { time = it }
    moods.forEachIndexed { i, m ->
        Line(m)
        Pic(
            sceneDrawable(art, i, seasons.indexOf(season), times.indexOf(time)),
            m,
            Modifier.size(178.dp),
        )
    }
    Action("Автоматически", close)
}
