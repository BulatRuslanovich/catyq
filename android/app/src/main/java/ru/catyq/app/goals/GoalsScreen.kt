package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.*

@Composable
internal fun GoalsScreen(state: DashboardState, open: Open) {
    val d = requireNotNull(state.dashboard)
    val book = d.book
    val hidden = LocalPrivacy.current
    val current = d.serverDate.orEmpty().take(7)
    val series = requireNotNull(d.projection)
    if (!hidden) {
        val c = LocalContentColor.current
        Canvas(Modifier.fillMaxWidth().height(120.dp)) {
            val max = series.get(12).coerceAtLeast(1)
            fun point(k: Int) =
                androidx.compose.ui.geometry.Offset(
                    8 + (size.width - 16) * k / 12,
                    size.height - 10 - (size.height - 24) * series.get(k) / max,
                )
            for (i in 0..12) {
                drawCircle(c, 7f, point(i))
                if (i > 0) drawLine(c, point(i - 1), point(i), 4f)
            }
        }
    }
    Line("Через полгода", amount(series.get(6)))
    Line("Через год", amount(series.get(12)))
    Line("Автокредит", book.loan_end.ifEmpty { "Указать график" }) {
        open("Автокредит", state.book)
    }
    Section("Мои цели")
    d.goals.forEach { r ->
        Line(
            r.name,
            amount(r.balance),
            if (r.amount > 0) "из " + amount(r.amount) else "Часть резерва",
        ) {
            open("Цель", state.edit("goals", r.id.orEmpty()))
        }
    }
    Line("По целям", amount(d.allocated))
    if (d.unassigned < 0L)
        Line("Сверить разницу", amount(d.unassigned)) { open("Сверка счетов", obj()) }
    Action("Добавить цель") { open("Цель", obj()) }
    Line("Цель месяца", amount(d.target))
    Line("В резерве", amount(d.reserve)) {
        if (d.month == current && !state.plan.optBoolean("closed")) open("Мой резерв", obj())
        else open("Сверка счетов", obj())
    }
}
