package ru.catyq.app

import androidx.compose.runtime.*
import org.json.*

@Composable
internal fun SheetForm.Reconcile() {
    val date = value("checkDate", dashboard.text("server_date"))
    TextEntry("checkDate", "Дата сверки", date)
    Caption("Пустые поля оставят счета без изменений")
    Caption("Укажите полные остатки из банка. Резерв уже входит в них.")
    accounts.forEach { TextEntry("sum." + it.text("id"), it.text("name") + " ₽", "", true) }
    val reserve = book.optLong("reserve").toBigDecimal().movePointLeft(2).toPlainString()
    TextEntry("reserve", "Оставить в резерве ₽", reserve, true)
    Line("По целям", amount(dashboard.optLong("allocated")))
    fun changes(): JSONObject {
        val list = JSONArray()
        accounts.forEach {
            val key = it.text("id")
            val prefix = "included.$date.$key."
            if (value("sum.$key").isNotBlank())
                list.put(
                    obj(
                        "id" to key,
                        "amount" to kopecks("sum.$key"),
                        "included" to
                            JSONObject(
                                values
                                    .filterKeys { it.startsWith(prefix) }
                                    .mapKeys { it.key.removePrefix(prefix) }
                                    .mapValues { it.value.toBoolean() }
                            ),
                    )
                )
        }
        return obj(
            "date" to date,
            "accounts" to list,
            "reserve" to parse(value("reserve", reserve).ifBlank { "0" }),
        )
    }
    BudgetReview(vm, "reconcile/preview", values.toMap(), ::changes) { result ->
        result.list("reviews").forEach { review ->
            val key = review.text("id")
            Section(names[key].orEmpty())
            review.list("rows").forEach { t ->
                val included = t.optBoolean("included")
                Line(
                    t.text("name"),
                    amount(t.optLong("amount")),
                    if (included) "Входит в остаток" else "После сверки",
                ) {
                    values["included.$date.$key." + t.text("id")] = (!included).toString()
                }
            }
            Line(
                "Разница с банком",
                if (review.isNull("difference")) "Неизвестно"
                else amount(review.optLong("difference")),
            )
        }
        result.list("balances").forEach { a ->
            Line(
                names[a.text("id")].orEmpty(),
                if (a.isNull("balance")) "Неизвестно" else amount(a.getLong("balance")),
            )
        }
        SaveAction("reconcile") { changes() }
    }
}
