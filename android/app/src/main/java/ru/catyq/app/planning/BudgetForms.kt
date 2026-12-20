package ru.catyq.app

import androidx.compose.runtime.*
import org.json.*

@Composable
internal fun SheetForm.MonthReview() {
    Line("Ожидается", amount(dashboard.optLong("expected")))
    Line("Осталось оплатить", amount(dashboard.optLong("pending")))
    Line(
        "Проверить",
        dashboard
            .list("rows")
            .count { it.text("kind") == "unknown" || it.text("category") == "Без категории" }
            .toString(),
    )
    dashboard.list("balances").forEach { a ->
        Line(
            names[a.text("id")] ?: "Счёт",
            if (a.isNull("difference")) "Нет сверки" else amount(a.optLong("difference")),
        )
    }
    val closed = record.optBoolean("closed")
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
