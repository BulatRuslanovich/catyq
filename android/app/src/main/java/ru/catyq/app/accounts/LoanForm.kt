package ru.catyq.app

import android.app.DatePickerDialog
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import org.json.*

internal data class LoanDue(val date: LocalDate, val amount: Long)

internal fun installments(debt: Long, monthly: Long, first: LocalDate): List<LoanDue> {
    require(debt in 1..10_000_000_000L && monthly in 1..10_000_000_000L)
    val count = (debt - 1) / monthly + 1
    require(count <= 1200 && first.year >= 1900 && first.plusMonths(count - 1).year <= 2199)
    return List(count.toInt()) { i ->
        LoanDue(first.plusMonths(i.toLong()), minOf(monthly, debt - monthly * i))
    }
}

private data class EditedDue(val date: String, val amount: String)

private fun Long.rubleInput() =
    toBigDecimal().movePointLeft(2).stripTrailingZeros().toPlainString().replace('.', ',')

private fun LocalDate.loanDate() = format(DateTimeFormatter.ofPattern("d MMM yyyy", ru))

@Composable
private fun LoanDate(label: String, date: String, today: LocalDate, change: (String) -> Unit) {
    val context = LocalContext.current
    val current = date.takeIf { it.isNotBlank() }?.let { LocalDate.parse(it) }
    Line(label, current?.loanDate() ?: "Выбрать") {
        val initial = current ?: today
        DatePickerDialog(
                context,
                { _, y, m, d -> change(LocalDate.of(y, m + 1, d).toString()) },
                initial.year,
                initial.monthValue - 1,
                initial.dayOfMonth,
            )
            .show()
    }
}

@Composable
private fun SheetForm.LoanPreview(
    rows: List<LoanDue>,
    monthly: Long,
    debt: Long,
    credited: Long,
    edit: () -> Unit,
) {
    var expanded by remember { mutableStateOf(false) }
    Section("До ${rows.last().date.loanDate()} · Платежей ${rows.size}")
    Caption("Последний взнос — ${amount(rows.last().amount)}")
    rows.forEachIndexed { index, p ->
        if (expanded || index < 6 || index == rows.lastIndex) {
            Line(
                p.date.loanDate(),
                amount(p.amount),
                "Останется " + amount((debt - (index + 1) * monthly).coerceAtLeast(0L)),
            )
        } else if (index == 6) Line("Показать весь график") { expanded = true }
    }
    Line("Поправить по графику банка", click = edit)
    if (credited < debt) {
        var scenario by remember { mutableStateOf(false) }
        Line("Если погасить часть досрочно", if (scenario) "Свернуть" else "") {
            scenario = !scenario
        }
        if (scenario) {
            TextEntry("extra", "Разовый взнос ₽", "", true)
            val extra = runCatching { parse(value("extra")) }.getOrNull()
            if (extra != null && extra in 1..(debt - credited)) {
                val left = debt - credited - extra
                if (left == 0L) Caption("Сумма покрывает весь остаток.")
                else {
                    val last = installments(debt - extra, monthly, rows.first().date).last()
                    Caption(
                        "Останется ${amount(left)}. Последний взнос ${last.date.loanDate()} — ${amount(minOf(left,last.amount))}."
                    )
                }
            } else if (value("extra").isNotBlank()) Caption("Укажите сумму в пределах остатка")
            Caption(
                "Оценка при прежнем платеже без пересчёта процентов. Сценарий не меняет график и не списывает деньги."
            )
        }
    }
}

@Composable
internal fun SheetForm.Loan() {
    val now = LocalDate.parse(dashboard.getString("server_date"))
    val saved = remember { record.list("loan_payments") }
    val template = book.optJSONObject("schedules")?.list("items")?.find { it.text("id") == "loan" }
    val templateDate =
        template?.text("date")?.takeIf { it.isNotBlank() }?.let { LocalDate.parse(it) }
    val next =
        templateDate?.let {
            val month =
                if (it.dayOfMonth.coerceAtMost(now.lengthOfMonth()) < now.dayOfMonth)
                    now.plusMonths(1)
                else now
            month.withDayOfMonth(it.dayOfMonth.coerceAtMost(month.lengthOfMonth()))
        }
    var auto by remember {
        mutableStateOf(
            !record.isNull("loan_monthly") ||
                (saved.isEmpty() &&
                    record.text("loan_end").isBlank() &&
                    record.isNull("last_payment"))
        )
    }
    var manual by remember {
        mutableStateOf(
            if (auto) emptyList()
            else saved.map { EditedDue(it.getString("date"), it.getLong("amount").rubleInput()) }
        )
    }
    var raised by remember { mutableStateOf(record.optBoolean("raised")) }
    val monthly =
        value(
            "monthly",
            cash("loan_monthly").ifBlank {
                (saved.firstOrNull()?.optLong("amount") ?: template?.optLong("amount") ?: 0L)
                    .takeIf { it > 0 }
                    ?.rubleInput()
                    .orEmpty()
            },
        )
    val date = value("first", saved.firstOrNull()?.text("date") ?: next?.toString().orEmpty())
    val debt = value("debt", cash("debt"))
    val rows =
        remember(auto, debt, monthly, date, manual) {
            runCatching {
                    if (auto) installments(parse(debt), parse(monthly), LocalDate.parse(date))
                    else
                        manual
                            .map { LoanDue(LocalDate.parse(it.date), parse(it.amount)) }
                            .also { list ->
                                require(
                                    list.size <= 1200 &&
                                        list.all { it.amount > 0 } &&
                                        list.distinctBy { it.date }.size == list.size
                                )
                            }
                }
                .getOrNull()
        }
    val paid = dashboard.optLong("loan_paid")
    val credited = if (saved.firstOrNull()?.text("date") == date) paid else 0L
    val total = saved.sumOf { it.getLong("amount") }
    if (total > 0 && dashboard.has("loan_paid")) {
        Section("По сохранённому графику")
        LinearProgressIndicator(
            progress = { paid.toFloat() / total },
            modifier = Modifier.fillMaxWidth(),
        )
        Caption("Выплачено ${amount(paid)} из ${amount(total)} · Осталось ${amount(total-paid)}")
    }
    fun edit() {
        if (!rows.isNullOrEmpty())
            manual = rows.map { EditedDue(it.date.toString(), it.amount.rubleInput()) }
        auto = false
    }
    Choices(listOf("По сумме", "Вручную"), if (auto) "По сумме" else "Вручную") {
        if (auto && it == "Вручную") {
            if (manual.isEmpty()) edit() else auto = false
        } else if (!auto && it == "По сумме") {
            if (date.isBlank()) values["first"] = manual.firstOrNull()?.date.orEmpty()
            if (monthly.isBlank()) values["monthly"] = manual.firstOrNull()?.amount.orEmpty()
            auto = true
        }
    }
    AmountEntry("debt", if (auto) "Остаток с процентами ₽" else "Остаток долга ₽")
    if (auto) {
        TextEntry("monthly", "Ежемесячный платёж ₽", monthly, true)
        LoanDate("Первый взнос по графику", date, now) { values["first"] = it }
        Caption(
            if (credited > 0)
                "Чтобы пересчитать оставшиеся взносы, обновите сумму и дату первого неоплаченного платежа."
            else
                "Начните с ближайшего неоплаченного взноса. Дальше платёж повторяется каждый месяц в то же число."
        )
        if (!rows.isNullOrEmpty()) LoanPreview(rows, parse(monthly), parse(debt), credited, ::edit)
        else if (debt.isNotBlank() && monthly.isNotBlank() && date.isNotBlank())
            Caption("Проверьте суммы и срок кредита")
    } else {
        if (manual.isEmpty()) {
            TextEntry("loan_end", "Месяц закрытия ГГГГ-ММ")
            AmountEntry("last_payment", "Последний взнос ₽")
        }
        Section("Точный график взносов")
        Caption("Укажите все оставшиеся платежи. Они заменят взносы из шаблона месяца.")
        manual.forEachIndexed { i, p ->
            LoanDate("Дата взноса ${i+1}", p.date, now) { s ->
                manual = manual.toMutableList().apply { set(i, p.copy(date = s)) }
            }
            Field("Взнос ₽", p.amount, true) { s ->
                manual = manual.toMutableList().apply { set(i, p.copy(amount = s)) }
            }
            Line("Убрать взнос ${i+1}") { manual = manual.filterIndexed { k, _ -> k != i } }
        }
        Line("Добавить взнос", "+") { manual = manual + EditedDue("", monthly) }
        if (!rows.isNullOrEmpty()) {
            val sum = rows.sumOf { it.amount }
            Line("Всего по графику", amount(sum))
            if (debt.isNotBlank() && runCatching { parse(debt) }.getOrNull() != sum)
                Caption("Сумма графика отличается от остатка. В плане будут суммы из строк.")
        }
    }
    var options by remember { mutableStateOf(false) }
    Line("Ставка и накопления", if (options) "Свернуть" else "") { options = !options }
    if (options) {
        AmountEntry("loan_rate_bps", "Годовая ставка, %")
        Caption("Для справки. Проценты уже входят в остаток и повторно не начисляются.")
        Line("После кредита откладывать 60 000 ₽ в месяц", if (raised) "Да" else "Нет") {
            raised = !raised
        }
    }
    Action("Подтвердить график") {
        if (rows == null) {
            vm.error.value = "Проверьте даты и суммы взносов"
            return@Action
        }
        runCatching {
                val rate =
                    value("loan_rate_bps", cash("loan_rate_bps"))
                        .takeIf { it.isNotBlank() }
                        ?.let { parse(it) }
                require(rate == null || rate in 0..100000L)
                val data =
                    obj(
                        "loan_end" to value("loan_end", record.text("loan_end")),
                        "raised" to raised,
                        "debt" to if (debt.isBlank()) null else parse(debt),
                        "loan_monthly" to if (auto) parse(monthly) else JSONObject.NULL,
                        "loan_rate_bps" to (rate ?: JSONObject.NULL),
                        "last_payment" to
                            if (
                                rows.isNotEmpty() ||
                                    value("last_payment", cash("last_payment")).isBlank()
                            )
                                null
                            else kopecks("last_payment"),
                        "payments" to
                            JSONArray(
                                rows.map {
                                    obj("date" to it.date.toString(), "amount" to it.amount)
                                }
                            ),
                    )
                vm.save("loans", data, close)
            }
            .onFailure { vm.error.value = "Проверьте суммы и ставку" }
    }
}
