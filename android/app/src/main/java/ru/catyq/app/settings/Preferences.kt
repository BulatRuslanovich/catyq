package ru.catyq.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.*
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
    val manga = LocalManga.current
    Segments(listOf("Классика", "Манга"), if (art) "Манга" else "Классика") {
        vm.setting("swap", manga != (it == "Манга"))
    }
    if (!art) {
        Choices(seasons, season) { season = it }
        Choices(times, time) { time = it }
    }
    moods.indices.chunked(2).forEach { pair ->
        Row(
            Modifier.fillMaxWidth().padding(top = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            pair.forEach { i ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Pic(
                        sceneDrawable(art, i, seasons.indexOf(season), times.indexOf(time)),
                        null,
                        Modifier.fillMaxWidth().aspectRatio(1f).clip(controlShape()),
                    )
                    Text(
                        moods[i],
                        Modifier.padding(top = 4.dp),
                        fontSize = 13.sp,
                        lineHeight = 17.sp,
                        textAlign = TextAlign.Center,
                    )
                }
            }
            if (pair.size == 1) Spacer(Modifier.weight(1f))
        }
    }
    Action("Готово", close)
}
