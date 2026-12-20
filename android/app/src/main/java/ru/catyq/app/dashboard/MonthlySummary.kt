package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.*
import java.time.YearMonth
import java.time.format.TextStyle

@Composable
internal fun MonthlySummary(state: DashboardState, open: Open, navigate: (Int) -> Unit) {
    val d = requireNotNull(state.dashboard)
    val month = YearMonth.parse(d.month).month.getDisplayName(TextStyle.FULL_STANDALONE, ru)
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val hidden = LocalPrivacy.current
    val canEdit = d.month == d.serverDate?.take(7) && !state.plan.optBoolean("closed")
    fun reserve() = if (canEdit) open("Мой резерв", obj()) else open("Сверка счетов", obj())
    SectionLink("За $month", "Сверить месяц") { open("Сверка месяца", state.plan) }
    if (manga) HorizontalDivider(thickness = 2.dp, color = c.onSurface) else HorizontalDivider()
    Expandable("Расходы", amount(requireNotNull(d.gross)), R.drawable.basket) {
        Row(
            Modifier.fillMaxWidth()
                .background(if (manga) c.surface else c.surfaceVariant, controlShape())
                .padding(vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TextButton({ navigate(1) }, Modifier.weight(1f)) { Text("Все операции  ›") }
            Column(
                Modifier.weight(1f)
                    .clickable { open("Бюджет", state.plan) }
                    .padding(horizontal = 10.dp)
            ) {
                Caption("Лимиты")
                Price(amount(d.categories.orEmpty().sumOf { it.limit }))
            }
        }
        d.categories.orEmpty().forEach { r ->
            Line(
                r.name,
                amount(r.spent),
                if (r.over > 0 && !hidden) "Превышение " + amount(r.over)
                else "из " + amount(r.limit),
            ) {
                open("Категория", state.category(r.name))
            }
            if (!hidden) Progress(r.used.toFloat() / r.limit.coerceAtLeast(1))
        }
        Line("Аналитика расходов") { open("Отчёты", obj()) }
        Line("Сверх плана", amount(requireNotNull(d.free))) { open("Расчёт", obj()) }
    }
    Expandable(
        "На текущих счетах",
        d.cash?.let { amount(it) } ?: if (hidden) "••••" else "Остаток не подтверждён",
        R.drawable.wallet,
    ) {
        d.book.accounts.forEach { account ->
            val balance = d.balances.orEmpty().find { it.id == account.id }?.balance
            Line(
                account.name,
                balance?.let { amount(it) }
                    ?: if (state.plan.optBoolean("closed")) "Неизвестно" else "Указать остаток",
                account.checked?.let { "Сверено " + dateLabel(it) }.orEmpty(),
            ) {
                open("Счёт", state.edit("accounts", account.id))
            }
        }
        if (!state.raw.isNull("low"))
            Line("Минимум до поступления", amount(state.raw.getLong("low"))) {
                open("По дням", obj())
            }
        state.raw
            .text("next")
            .takeIf { it.isNotBlank() }
            ?.let { Line("Следующее поступление", dateLabel(it)) }
        TextButton({ open("Сверка счетов", obj()) }, Modifier.fillMaxWidth()) {
            Text("Сверить счета", color = c.secondary)
        }
    }
    Expandable("Накопления", amount(d.capital), R.drawable.savings) {
        val frame =
            if (manga)
                Modifier.printShadow(if (c.surface.luminance() < .5f) Color.Black else c.onSurface)
                    .border(2.dp, c.onSurface, controlShape())
            else Modifier
        Row(
            Modifier.fillMaxWidth()
                .padding(bottom = 9.dp)
                .then(frame)
                .background(if (manga) c.surface else c.surfaceVariant, controlShape())
                .clickable(onClick = ::reserve)
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("В резерве", fontSize = 14.sp)
                Price(amount(d.reserve), size = 18)
            }
            Chevron(tint = c.onSurface)
        }
        val source = state.book.text("reserve_account")
        val account = d.book.accounts.find { it.id == source }
        val balance = d.balances.orEmpty().find { it.id == source }?.balance
        if (account != null && balance != null)
            Line(account.name + " · вне резерва", amount(balance - d.reserve), click = ::reserve)
        Line("Цель месяца", amount(d.target)) { open("Бюджет", state.plan) }
        Line("Переведено", amount(d.saved)) { open("Переводы", obj()) }
        if (!state.raw.isNull("previous_capital"))
            Line("Накоплено ранее", amount(state.raw.getLong("previous_capital")))
    }
}
