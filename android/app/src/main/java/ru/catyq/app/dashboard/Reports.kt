package ru.catyq.app

import androidx.compose.runtime.*
import org.json.*

@Composable
internal fun SheetForm.Reports() {
    if (title == "Расчёт" && dashboard.optBoolean("partial_month"))
        Caption("Неполный месяц · учтены записанные операции")
    if (title == "Расчёт") {
        Line("Всего на счетах", amount(dashboard.optLong("total"))) { open("Сверка счетов", obj()) }
        dashboard.list("balances").forEach { a ->
            Line(
                names[a.text("id")].orEmpty(),
                if (a.isNull("balance")) "Неизвестно" else amount(a.getLong("balance")),
            ) {
                open("Сверка счетов", obj())
            }
        }
        Line("Резерв", amount(dashboard.optLong("reserve"))) { open("Сверка счетов", obj()) }
        Line("Из него по целям", amount(dashboard.optLong("allocated"))) {
            open("Сверка счетов", obj())
        }
        if (dashboard.optLong("unassigned") < 0L)
            Caption("По целям распределено больше, чем в резерве.")
        Caption("Резерв не участвует в ежедневных расходах.")
        dashboard.optJSONObject("day_budget")?.let {
            DayDetails(ApiContract.dayBudget(it.toString()), dashboard, vm, open)
        }
        Section("Календарный месяц")
        mapOf(
                "forecast" to "До конца месяца",
                "daily" to "В день до конца месяца",
                "variable" to "Лимиты",
                "free" to "Сверх плана",
            )
            .forEach { (key, title) ->
                Line(title, amount(dashboard.optLong(key))) {
                    open("Бюджет", dashboard.getJSONObject("plan"))
                }
            }
        dashboard.list("categories").forEach { c ->
            Line(c.text("name"), amount(c.optLong("left"))) {
                open("Бюджет", dashboard.getJSONObject("plan"))
            }
        }
        Line("Прогноз по дням") { open("По дням", obj()) }
    }
    if (title == "Отчёты") SpendingAnalytics(dashboard, vm, open)
}
