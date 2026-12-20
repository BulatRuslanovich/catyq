package ru.catyq.app

import androidx.compose.runtime.*

@Composable
internal fun PlanningScreen(state: DashboardState, open: Open) {
    val d = requireNotNull(state.dashboard)
    val items = d.items.orEmpty()
    fun missing(i: ApiContract.Item) =
        i.kind == "income" && i.overdue && i.status !in listOf("closed", "cancelled", "draft")
    Line("В день до конца месяца", amount(requireNotNull(d.daily))) { open("Расчёт", obj()) }
    Action("Поездка в Челны") {
        open("Событие", obj("name" to "Поездка в Челны", "category" to "Топливо"))
    }
    Action("Добавить событие") { open("Событие", obj()) }
    for (done in listOf(false, true)) {
        Section(if (done) "Завершено" else "Предстоит")
        items
            .filter { (it.left == 0L && !missing(it)) == done }
            .forEach { r ->
                Line(
                    r.name,
                    amount(
                        if (missing(r)) r.amount - r.fact
                        else if (r.status == "included") r.amount else if (done) r.fact else r.left
                    ),
                    dateLabel(r.date.orEmpty()),
                ) {
                    open("Событие", state.edit("items", r.id.orEmpty()))
                }
            }
    }
    Line("Изменить бюджет") { open("Бюджет", state.plan) }
    Line("Прогноз по дням") { open("По дням", obj()) }
}
