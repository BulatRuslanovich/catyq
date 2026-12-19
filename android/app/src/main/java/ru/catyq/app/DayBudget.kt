package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.dp
import org.json.JSONObject

internal fun periodLabel(salary: String?, days: Int): String {
    val word =
        when {
            days % 100 in 11..14 -> "дней"
            days % 10 == 1 -> "день"
            days % 10 in 2..4 -> "дня"
            else -> "дней"
        }
    return (if (salary == null) "До конца месяца" else "До зарплаты " + dateLabel(salary)) +
        " · $days $word"
}

@Composable
internal fun DaySummary(d: ApiContract.Dashboard, vm: Model, open: Open) {
    val q = d.dayBudget
    val hidden = LocalPrivacy.current
    if (q != null) {
        Column(
            Modifier.fillMaxWidth().clickable { open("Расчёт", obj()) }.padding(vertical = 12.dp)
        ) {
            Text("Потрачено " + amount(q.spent) + " из " + amount(q.limit))
            if (!hidden) {
                val ink = LocalContentColor.current
                val paper = MaterialTheme.colorScheme.surface
                val manga = LocalManga.current
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    Canvas(Modifier.weight(1f).height(12.dp).border(1.dp, ink).padding(2.dp)) {
                        val width = size.width * q.usage / 100f
                        drawRect(ink, size = Size(width, size.height))
                        if (manga) {
                            var x = 0f
                            while (x + 4.dp.toPx() < width) {
                                drawLine(
                                    paper,
                                    Offset(x, size.height),
                                    Offset(x + 4.dp.toPx(), 0f),
                                    1.dp.toPx(),
                                )
                                x += 7.dp.toPx()
                            }
                        }
                    }
                    Text("  ${q.usage}%")
                }
                if (q.over > 0) Heading("Лимит превышен на " + amount(q.over))
            }
        }
        if (!hidden) {
            q.risk?.let {
                Line(
                    "Нехватка " + dateLabel(it.date),
                    amount(it.amount),
                    if (q.guide == 0L) "Проверьте обязательные платежи."
                    else "При расходах по " + amount(q.guide) + " в день. Проверьте платежи.",
                ) {
                    open("По дням", obj())
                }
            }
            q.late.forEach { e ->
                Line(e.name, dateLabel(e.date), "Подтвердите доход или перенесите дату") {
                    vm.visit(e.date.take(7), e.id, open)
                }
            }
        }
    }
    Line("На картах", d.card?.let { amount(it) } ?: "Неизвестно") { open("Сверка счетов", obj()) }
    if (!hidden && q != null && q.transfer > 0)
        Caption("Можно перевести " + amount(q.transfer) + " с накопительного счёта")
    if (d.unknownAccounts > 0) Caption("Учтены только известные остатки")
    if (q != null && d.salary == null)
        Line("Пока считаем до конца месяца", "Указать дату", "Введите дату и сумму зарплаты") {
            open("Бюджет", requireNotNull(vm.state.value).plan)
        }
    if (!hidden && q != null && q.expected > 0) {
        q.events
            .filter { it.amount > 0 }
            .forEach { e ->
                Line("В расчёте · " + e.name, amount(e.amount), "Ожидается " + dateLabel(e.date)) {
                    vm.visit(e.date.take(7), e.id, open)
                }
            }
        Caption("Без поступлений — " + amount(q.without_income) + " в день")
    }
    Line("На накопительных", amount(d.capital)) { open("Сверка счетов", obj()) }
    Line("Всего на счетах", amount(requireNotNull(d.total))) { open("Сверка счетов", obj()) }
    Line("Резерв", amount(d.reserve)) { open("Сверка счетов", obj()) }
    if (q == null) return
    Section(if (d.salary == null) "До конца месяца" else "До зарплаты")
    Line("Обязательные платежи", amount(q.pending)) { open("Расчёт", obj()) }
    Line("Доступно сейчас", amount(q.available)) { open("Расчёт", obj()) }
    Line("Ожидается", amount(q.expected)) { open("Расчёт", obj()) }
    Line("Бюджет на период", amount(q.balance)) { open("Расчёт", obj()) }
    Line("Останется с резервом", amount(q.projected)) { open("По дням", obj()) }
    Section("Ближайшие события")
    q.events.take(4).forEach { e ->
        Line(e.name, amount(e.amount), dateLabel(e.date)) { vm.visit(e.date.take(7), e.id, open) }
    }
    d.salary?.let { date -> Line("Зарплата", dateLabel(date)) { vm.visit(date.take(7), "", open) } }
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
            it.text("date") == d.text("today") && it.text("kind") in listOf("expense", "refund")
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
