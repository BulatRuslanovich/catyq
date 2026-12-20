package ru.catyq.app

import android.app.DatePickerDialog
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.*
import java.time.*

@Composable
private fun PlanDate(d: ApiContract.Dashboard, day: String, selectDay: (String) -> Unit) {
    val context = LocalContext.current
    val c = MaterialTheme.colorScheme
    val period = YearMonth.parse(d.month)
    Row(
        Modifier.fillMaxWidth().padding(vertical = 7.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Caption("Перейти к дате")
        FilledTonalButton(
            onClick = {
                val date =
                    LocalDate.parse(day.ifEmpty { d.today })
                        .coerceIn(period.atDay(1), period.atEndOfMonth())
                val zone = ZoneId.systemDefault()
                DatePickerDialog(
                        context,
                        { _, y, m, n -> selectDay(LocalDate.of(y, m + 1, n).toString()) },
                        date.year,
                        date.monthValue - 1,
                        date.dayOfMonth,
                    )
                    .apply {
                        datePicker.minDate =
                            period.atDay(1).atStartOfDay(zone).toInstant().toEpochMilli()
                        datePicker.maxDate =
                            period.atEndOfMonth().atStartOfDay(zone).toInstant().toEpochMilli()
                        show()
                    }
            },
            shape = controlShape(),
            colors =
                ButtonDefaults.filledTonalButtonColors(
                    containerColor = c.surfaceVariant,
                    contentColor = c.onSurface,
                ),
            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
        ) {
            Text(if (day.isEmpty()) "Выбрать" else dateLabel(day))
            Icon(
                painterResource(R.drawable.calendar),
                "День плана",
                Modifier.padding(start = 10.dp).size(18.dp),
            )
        }
    }
}

@Composable
private fun PlanEvent(state: DashboardState, row: ApiContract.Item, open: Open) {
    val missing =
        row.kind == "income" && row.overdue && row.status !in listOf("closed", "cancelled", "draft")
    val value =
        when {
            missing -> row.amount - row.fact
            row.status == "included" -> row.amount
            row.left == 0L -> row.fact
            else -> row.left
        }
    val icon =
        when {
            row.left == 0L && !missing -> R.drawable.check
            row.kind == "income" -> R.drawable.received
            row.id == "net" ||
                row.name.contains("интернет", true) ||
                row.name.contains("связь", true) -> R.drawable.wifi
            row.id == "home" ||
                row.name.contains("коммун", true) ||
                row.name.contains("дом", true) -> R.drawable.building
            row.name.contains("авто", true) || row.name.contains("поездка", true) -> R.drawable.car
            row.id == "loan" || row.name.contains("кредит", true) -> R.drawable.banknote
            else -> R.drawable.wallet
        }
    val detail =
        when {
            row.status == "included" -> " · учтено в остатке"
            row.overdue && (missing || row.left != 0L) -> " · просрочено"
            else -> ""
        }
    Line(row.name, amount(value), dateLabel(row.date.orEmpty()) + detail, icon) {
        open("Событие", state.edit("items", row.id))
    }
}

@Composable
internal fun PlanningScreen(
    state: DashboardState,
    open: Open,
    day: String,
    selectDay: (String) -> Unit,
) {
    val d = requireNotNull(state.dashboard)
    val items = d.items.orEmpty().filter { day.isEmpty() || it.date == day }
    val (income, payments) = items.partition { it.kind == "income" }
    val (pending, completed) = payments.partition { it.left != 0L }
    val (due, undated) = pending.partition { it.date != null }
    fun event() = if (day.isEmpty()) obj() else obj("date" to day)
    Spacer(Modifier.height(10.dp))
    Action("Добавить событие") { open("Событие", event()) }
    if (day.isNotEmpty()) SectionLink(dateLabel(day), "Весь месяц") { selectDay("") }
    else Section("Предстоит")
    if (LocalManga.current)
        HorizontalDivider(thickness = 2.dp, color = MaterialTheme.colorScheme.onSurface)
    else HorizontalDivider()
    PlanDate(d, day, selectDay)
    if (items.isEmpty())
        Caption(if (day.isEmpty()) "На этот месяц событий нет" else "На этот день событий нет")
    due.forEach { PlanEvent(state, it, open) }
    if (due.isNotEmpty()) {
        Spacer(Modifier.height(10.dp))
        Caption("После оплаты откройте платёж и выберите «Создать оплату».")
    }
    for ((title, group) in
        listOf("Без даты" to undated, "Поступления" to income, "Завершено" to completed)) {
        if (group.isEmpty()) continue
        Section(title)
        if (LocalManga.current)
            HorizontalDivider(thickness = 2.dp, color = MaterialTheme.colorScheme.onSurface)
        else HorizontalDivider()
        group.forEach { PlanEvent(state, it, open) }
    }
    Spacer(Modifier.height(18.dp))
    if (d.month == d.serverDate?.take(7) && !state.plan.optBoolean("closed")) {
        Line("Обязательный платёж", "Добавить") { open("Новый платёж", event()) }
        Line("Зарплата", d.salary?.let(::dateLabel) ?: "Указать") {
            open("Ближайшая зарплата", obj())
        }
    }
    Line("Запланировать поездку") {
        open("Событие", event().put("name", "Поездка в Челны").put("category", "Топливо"))
    }
    Line("В день до конца месяца", amount(requireNotNull(d.daily))) { open("Расчёт", obj()) }
    Line("Изменить бюджет") { open("Бюджет", state.plan) }
    Line("Прогноз по дням") { open("По дням", obj()) }
    Line("Сверка месяца", if (state.plan.optBoolean("closed")) "Закрыт" else "Открыт") {
        open("Сверка месяца", state.plan)
    }
}
