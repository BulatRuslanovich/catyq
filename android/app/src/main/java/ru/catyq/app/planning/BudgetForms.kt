package ru.catyq.app

import androidx.compose.runtime.*
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import org.json.*

@Composable
internal fun SheetForm.MonthReview() {
    val period = YearMonth.parse(dashboard.text("month"))
    val closed = record.optBoolean("closed")
    val serverDate = dashboard.text("server_date")
    Section("Итоги за " + period.format(DateTimeFormatter.ofPattern("LLLL yyyy", ru)))
    Line("Ожидаемые доходы", amount(dashboard.optLong("expected")))
    Line("Осталось оплатить", amount(dashboard.optLong("pending")))
    Line("Прогноз на конец месяца", amount(dashboard.optLong("forecast")))
    val rows = dashboard.list("rows")
    val pending =
        rows.count { it.text("kind") == "unknown" || it.text("category") == "Без категории" }
    if (pending == 0) Line("Все операции разобраны", "✓")
    else Line("Проверить операции", pending.toString(), "Операции → Проверить")
    val unpaired =
        rows.count {
            it.text("kind") == "transfer" &&
                it.text("peer").isBlank() &&
                it.text("original").isBlank()
        }
    if (unpaired > 0) Line("Переводы без второго счёта", unpaired.toString())
    val saved = dashboard.optLong("saved")
    val target = dashboard.optLong("target")
    if (saved < 0) Line("Из накоплений использовано", amount(-saved))
    if (saved > 0) Line("Отложено за месяц", amount(saved))
    if (!closed && target > 0 && saved < target && accounts.any { it.text("kind") == "saving" })
        Line("Осталось до цели накоплений", amount(target - saved))
    Section("Остатки по счетам")
    Caption(
        "Разница показана на дату сверки. После подтверждения Catyq считает остаток от введённой суммы."
    )
    dashboard.list("balances").forEach { a -> BalanceStatus(a) }
    if (!closed && period.toString() <= serverDate.take(7)) {
        Action("Сверить остатки") {
            open(
                "Сверка счетов",
                obj(
                    "checkDate" to minOf(period.atEndOfMonth().toString(), serverDate),
                    "fromMonthReview" to true,
                ),
            )
        }
    }
    Caption(
        if (closed) "Месяц закрыт. Чтобы изменить записи, откройте его для пересмотра."
        else "Закрытие сохранит итоги месяца. Позже месяц можно открыть для пересмотра."
    )
    Action(if (closed) "Открыть для пересмотра" else "Закрыть месяц") {
        vm.save(
            "plans/" + dashboard.text("month") + if (closed) "/reopen" else "/close",
            obj(),
            close,
        )
    }
}

@Composable
internal fun SheetForm.Budget() {
    val limits = record.getJSONObject("limits")
    val entries = record.list("items")
    for (k in limits.keys()) {
        TextEntry(
            "limit" + k,
            k + " ₽",
            limits.getLong(k).toBigDecimal().movePointLeft(2).toPlainString(),
            true,
        )
    }
    AmountEntry("target", "Накопления ₽")
    entries.forEach { i ->
        val key = i.text("id")
        TextEntry(
            "sum" + key,
            i.text("name") + " ₽",
            i.getLong("amount").toBigDecimal().movePointLeft(2).toPlainString(),
            true,
        )
        TextEntry("day" + key, "Дата ГГГГ-ММ-ДД", i.text("date"))
    }
    fun planData(): JSONObject {
        val plan = data()
        plan.put("target", kopecks("target"))
        for (k in limits.keys()) if (values.containsKey("limit" + k))
            plan.getJSONObject("limits").put(k, kopecks("limit" + k))
        plan.list("items").forEach { i ->
            val key = i.text("id")
            if (values.containsKey("sum" + key)) i.put("amount", kopecks("sum" + key))
            if (values.containsKey("day" + key)) i.put("date", nullable(value("day" + key)))
        }
        return plan
    }
    if (title == "Шаблон") SaveAction("schedules") { planData() }
    else
        BudgetReview(vm, "budget/preview", values.toMap(), ::planData) {
            SaveAction("plans/" + dashboard.text("month")) { planData() }
        }
}
