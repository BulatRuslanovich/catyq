package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.LocalDate
import java.time.format.TextStyle

@Composable
private fun Payment(
    name: String,
    date: String,
    value: Long?,
    detail: String = "",
    action: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val hidden = LocalPrivacy.current
    val day = date.takeIf { it.isNotEmpty() }?.let(LocalDate::parse)
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 62.dp)
            .clickable(onClick = action)
            .padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (day != null)
            Column(
                Modifier.widthIn(min = 30.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Heading(day.dayOfMonth.toString(), size = 20)
                Text(
                    day.month.getDisplayName(TextStyle.SHORT, ru).take(3),
                    color = c.onSurfaceVariant,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 14.sp,
                )
            }
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, lineHeight = 19.sp)
            Caption(
                detail.ifEmpty { day?.dayOfWeek?.getDisplayName(TextStyle.FULL, ru) ?: "Без даты" }
            )
        }
        if (value != null) {
            val income = value > 0 && !hidden
            Price(
                (if (income) "+" else "") + amount(value),
                Modifier.widthIn(max = 145.dp),
                15,
                if (income && !LocalManga.current) c.tertiary else c.onSurface,
            )
        }
    }
    HorizontalDivider()
}

@Composable
internal fun TodayScreen(
    state: DashboardState,
    vm: Model,
    open: Open,
    navigate: (Int) -> Unit,
    pick: () -> Unit,
    selectDay: (String) -> Unit,
) {
    val d = requireNotNull(state.dashboard)
    val current = d.serverDate.orEmpty().take(7)
    val edit = d.month == current && !state.plan.optBoolean("closed")
    val q = d.dayBudget?.takeIf { d.month >= current }
    val hidden = LocalPrivacy.current
    val c = MaterialTheme.colorScheme
    fun accounts() = open("Сверка счетов", obj())
    fun calc() = open("Расчёт", obj())
    if (q != null) {
        if (!hidden) {
            q.late.forEach { e ->
                Line(e.name, dateLabel(e.date), "Подтвердите доход или перенесите дату") {
                    vm.visit(e.date.take(7), e.id, open)
                }
            }
            if (q.transfer > 0)
                Line("С накопительного на траты сегодня", amount(q.transfer), click = ::accounts)
        }
        if (d.salary == null)
            Row(
                Modifier.fillMaxWidth()
                    .padding(top = 8.dp)
                    .background(c.surfaceVariant, controlShape())
                    .clickable {
                        if (edit) open("Ближайшая зарплата", obj()) else open("Бюджет", state.plan)
                    }
                    .padding(12.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(painterResource(R.drawable.banknote), null, Modifier.size(18.dp))
                Text(
                    "Пока считаем до конца месяца. Укажите дату и сумму зарплаты",
                    fontSize = 14.sp,
                    lineHeight = 20.sp,
                )
            }
        if (!hidden && q.expected > 0) {
            Column(
                Modifier.fillMaxWidth().clickable(onClick = ::calc).padding(vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                q.events
                    .filter { it.amount > 0 }
                    .forEach { e ->
                        Text(
                            "В расчёте · " +
                                e.name +
                                " " +
                                amount(e.amount) +
                                " · " +
                                dateLabel(e.date),
                            fontSize = 14.sp,
                            fontWeight = FontWeight.SemiBold,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                    }
                Caption("Без поступлений — " + amount(q.without_income) + " в день")
            }
        }
    } else if (d.dayBudget == null) {
        Expandable("На счетах", d.total?.let { amount(it) } ?: "Нет данных", R.drawable.wallet) {
            Line("На картах", d.card?.let { amount(it) } ?: "Неизвестно", click = ::accounts)
            Line("На накопительных", amount(d.capital), click = ::accounts)
            Line("Из них в резерве", amount(d.reserve), click = ::accounts)
            Line("В том числе на кредит", amount(d.loanReserve), click = ::accounts)
        }
    }
    if (d.unknownAccounts > 0)
        Line("Учтены только известные остатки", "Сверить", click = ::accounts)
    SectionLink("Ближайшие события", "Весь план") { selectDay("") }
    if (d.month == current) WeekStrip(d, choose = selectDay)
    if (q != null) {
        q.events.take(4).forEach { e ->
            val local = d.items.orEmpty().find { it.id == e.id && e.date.startsWith(d.month) }
            val detail =
                when {
                    local?.overdue == true -> "Просрочено"
                    local != null && local.fact != 0L -> "Оплачено " + amount(local.fact)
                    else -> ""
                }
            Payment(e.name, e.date, e.amount, detail) {
                if (local != null) open("Событие", state.edit("items", local.id))
                else vm.visit(e.date.take(7), e.id, open)
            }
        }
        d.salary?.let { date ->
            val salary =
                d.items.orEmpty().find {
                    it.kind == "income" &&
                        it.date == date &&
                        it.id.substringBefore('@') in listOf("salary", "advance") &&
                        it.left > 0
                }
            Payment("Зарплата", date, salary?.left) {
                vm.visit(date.take(7), salary?.id.orEmpty(), open)
            }
        }
        if (q.events.isEmpty() && d.salary == null)
            Text("Нет предстоящих платежей", Modifier.padding(vertical = 12.dp), fontSize = 14.sp)
    } else {
        d.items
            .orEmpty()
            .filter { it.left > 0 }
            .take(3)
            .forEach { item ->
                Payment(
                    item.name,
                    item.date.orEmpty(),
                    if (item.kind == "income") item.left else -item.left,
                ) {
                    open("Событие", state.edit("items", item.id))
                }
            }
    }
    TextButton({ open("Событие", obj()) }, Modifier.fillMaxWidth()) {
        Text("＋  Запланировать", color = c.secondary, fontWeight = FontWeight.SemiBold)
    }
    if (q != null) {
        HorizontalDivider(Modifier.padding(top = 8.dp))
        Expandable(
            if (d.salary == null) "Прогноз до конца месяца" else "Прогноз до зарплаты",
            daysLabel(q.days),
            R.drawable.calendar,
            forecast = true,
        ) {
            Line("На счетах", d.total?.let { amount(it) } ?: "Нет данных", click = ::accounts)
            Line("Из них в резерве", amount(d.reserve)) {
                if (edit) open("Мой резерв", obj()) else accounts()
            }
            Line("Обязательные платежи", amount(q.pending), click = ::calc)
            Line("Доступно сейчас", amount(q.available), click = ::calc)
            Line("Ожидается", amount(q.expected), click = ::calc)
            Line("Бюджет на " + daysLabel(q.days), amount(q.balance), click = ::calc)
            Line("Прогноз остатка с резервом", amount(q.projected)) { open("По дням", obj()) }
            TextButton({ open("По дням", obj()) }, Modifier.fillMaxWidth()) {
                Text("По дням", color = c.secondary)
            }
        }
    }
    MonthlySummary(state, open, navigate)
    if (edit) {
        Spacer(Modifier.height(14.dp))
        Line("Как вести бюджет", icon = R.drawable.info) { open("Как вести бюджет", obj()) }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            listOf(
                    Triple("Резерв", R.drawable.savings, "Мой резерв"),
                    Triple("Зарплата", R.drawable.banknote, "Ближайшая зарплата"),
                    Triple("Платежи", R.drawable.calendar, "Мои платежи"),
                )
                .forEach { (label, icon, title) ->
                    TextButton(
                        { open(title, obj()) },
                        Modifier.weight(1f),
                        shape = controlShape(),
                        contentPadding = PaddingValues(horizontal = 2.dp),
                        colors =
                            ButtonDefaults.textButtonColors(
                                containerColor = c.surfaceVariant,
                                contentColor = c.onSurfaceVariant,
                            ),
                    ) {
                        Icon(painterResource(icon), null, Modifier.size(16.dp))
                        Text(" " + label, fontSize = 12.sp)
                    }
                }
        }
    }
    TextButton(pick, Modifier.fillMaxWidth()) {
        Text(
            if (d.book.partial) "Выписка · неполное покрытие счетов" else "Загрузить выписку",
            color = c.onSurfaceVariant,
            fontSize = 12.sp,
        )
    }
}
