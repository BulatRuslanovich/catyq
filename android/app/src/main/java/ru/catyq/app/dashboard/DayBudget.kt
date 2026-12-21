package ru.catyq.app

import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONObject

internal data class DayStatus(
    val label: String,
    val gap: ApiContract.Shortage? = null,
    val tomorrow: String? = null,
)

internal fun ApiContract.DayBudget.dayStatus(shortage: ApiContract.Shortage?): DayStatus {
    // The monthly forecast can extend past payday. The uncapped guide can
    // also run short even when the recommended limit covers every bill.
    val gap = shortage?.takeIf { it.date <= end } ?: risk?.takeIf { balance < 0 }
    if (gap != null) return DayStatus("Риск нехватки денег", gap)
    if (over <= 0) return DayStatus("В пределах бюджета")
    val next = tomorrow ?: return DayStatus("Дневной лимит исчерпан")
    val change =
        when {
            next < limit -> "−${money(limit - next)}"
            next > limit -> "+${money(next - limit)}"
            else -> "без изменений"
        }
    return DayStatus(
        "Лимит перераспределён",
        tomorrow = "Лимит на завтра — ${money(next)} ($change)",
    )
}

internal fun periodLabel(salary: String?, days: Int, includeDate: Boolean = true): String {
    val duration = daysLabel(days)
    if (!includeDate)
        return (if (salary == null) "До конца месяца" else "До зарплаты") + " $duration"
    return (if (salary == null) "До конца месяца" else "До зарплаты " + dateLabel(salary)) +
        " · $duration"
}

internal fun daysLabel(days: Int): String {
    val word =
        when {
            days % 100 in 11..14 -> "дней"
            days % 10 == 1 -> "день"
            days % 10 in 2..4 -> "дня"
            else -> "дней"
        }
    return "$days $word"
}

@Composable
internal fun DayDetails(q: ApiContract.DayBudget, d: JSONObject, vm: Model, open: Open) {
    fun flow() = open("По дням", obj())
    Section(periodLabel(d.text("salary").ifBlank { null }, q.days))
    Line("После резерва", amount(q.after_reserve)) { open("Сверка счетов", obj()) }
    Line("Уже исключено на платежи", amount(q.pending)) { flow() }
    q.events
        .filter { it.amount < 0 }
        .forEach { e ->
            Line(e.name, amount(e.amount), dateLabel(e.date)) {
                vm.visit(e.date.take(7), e.id, open)
            }
        }
    Line("Доступно сейчас", amount(q.available)) { flow() }
    Line("Ещё не поступило", amount(q.expected)) { flow() }
    q.events
        .filter { it.amount > 0 }
        .forEach { e ->
            Line(e.name, amount(e.amount), dateLabel(e.date)) {
                vm.visit(e.date.take(7), e.id, open)
            }
        }
    if (!d.isNull("salary")) Caption("Следующая зарплата не входит в текущий бюджет.")
    Line("Бюджет сейчас", amount(q.balance)) { flow() }
    Section("Сегодня")
    Line("На начало дня", amount(q.opening), "Возвращаем в расчёт траты за сегодня") { flow() }
    Caption(amount(q.opening) + " ÷ " + q.days + " дн. = " + amount(q.guide) + " в день")
    q.risk?.let {
        Caption(
            "При таком расходе " +
                dateLabel(it.date) +
                " не хватит " +
                amount(it.amount) +
                ". Лимит учитывает порядок платежей."
        )
    }
    Line("Дневной лимит", amount(q.limit)) { flow() }
    Line("Потрачено сегодня", amount(q.spent)) { flow() }
    d.list("rows")
        .filter {
            it.text("date") == d.text("today") &&
                !it.optBoolean("from_reserve") &&
                it.text("kind") in listOf("expense", "refund")
        }
        .forEach { t -> Line(t.text("name"), amount(t.getLong("amount"))) { open("Операция", t) } }
    Line("Осталось сегодня", amount(q.remaining)) { flow() }
    if (q.over > 0) Line("Превышение", amount(q.over)) { flow() }
    Line("Без поступлений в день", amount(q.without_income)) { flow() }
    q.tomorrow?.let { Line("Завтра, если больше не тратить", amount(it)) { flow() } }
    Caption("Неиспользованные сегодня деньги распределятся на оставшиеся дни.")
}

@Composable
internal fun DayPreview(d: JSONObject) {
    val q = d.optJSONObject("day_budget")?.let { ApiContract.dayBudget(it.toString()) }
    if (q == null) {
        Caption("Укажите хотя бы один остаток")
        return
    }
    Section(periodLabel(d.text("salary").ifBlank { null }, q.days))
    Line("Доступно сейчас", amount(q.available))
    Line("Ожидается", amount(q.expected))
    Line("Лимит дня", amount(q.limit))
    Line("Осталось сегодня", amount(q.remaining))
    Line("Останется с резервом", amount(q.projected))
    q.events.forEach { Line(it.name, amount(it.amount), dateLabel(it.date)) }
}
