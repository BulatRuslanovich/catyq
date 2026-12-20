package ru.catyq.app

import androidx.compose.runtime.*
import org.json.*

@Composable
internal fun SheetForm.Account() {
    TextEntry("name", "Название")
    TextEntry("date", "Дата начала", iso)
    AmountEntry("opening", "Начальный остаток ₽")
    Line("Сверить остатки") { open("Сверка счетов", obj()) }
    val kind = record.text("kind").ifBlank { "card" }
    OptionPicker(
        "kind",
        mapOf("cash" to "Наличные", "card" to "Карта", "saving" to "Накопительный"),
        kind,
    )
    SaveAction(if (id.isBlank()) "accounts" else "accounts/$id") {
        val a =
            data()
                .put("name", value("name", record.text("name")))
                .put("date", value("date", iso))
                .put("kind", value("kind", kind))
                .put("checked", nullable(value("checked", record.text("checked"))))
        for (k in listOf("opening", "bank_balance")) a.put(
            k,
            if (value(k, cash(k)).isBlank()) JSONObject.NULL else kopecks(k),
        )
        a
    }
}

@Composable
internal fun SheetForm.Goal() {
    TextEntry("name", "Название")
    val loan = value("name", record.text("name")).trim().equals("На кредит", ignoreCase = true)
    AmountEntry("amount", if (loan) "Сумма досрочного взноса ₽" else "Стоимость ₽")
    AmountEntry("allocated", "Выделено за всё время ₽")
    TextEntry("deadline", "Срок ГГГГ-ММ-ДД")
    SaveAction(if (id.isBlank()) "goals" else "goals/$id") {
        data()
            .put("name", value("name", record.text("name")))
            .put("amount", kopecks("amount"))
            .put("allocated", kopecks("allocated"))
            .put("deadline", nullable(value("deadline", record.text("deadline"))))
    }
}

@Composable
internal fun SheetForm.Loan() {
    TextEntry("loan_end", "Месяц закрытия ГГГГ-ММ")
    AmountEntry("debt", "Остаток долга ₽")
    AmountEntry("last_payment", "Последний взнос ₽")
    var raised by remember { mutableStateOf(record.optBoolean("raised")) }
    Line("Увеличить цель до 60 000 ₽", if (raised) "Да" else "Нет") { raised = !raised }
    SaveAction("loans") {
        obj(
            "loan_end" to value("loan_end", record.text("loan_end")),
            "raised" to raised,
            "debt" to if (value("debt", cash("debt")).isBlank()) null else kopecks("debt"),
            "last_payment" to
                if (value("last_payment", cash("last_payment")).isBlank()) null
                else kopecks("last_payment"),
        )
    }
}
