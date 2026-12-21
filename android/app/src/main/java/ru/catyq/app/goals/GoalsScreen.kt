package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import java.time.YearMonth
import java.time.format.TextStyle
import kotlin.math.roundToInt
import org.json.JSONObject

private fun YearMonth.title() =
    month.getDisplayName(TextStyle.FULL_STANDALONE, ru).replaceFirstChar { it.uppercase() } +
        " " +
        year

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Projection(month: String, series: List<Long>, timeline: List<JSONObject>) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val periods = mapOf("3 мес." to 3, "6 мес." to 6, "Год" to 12)
    var period by rememberSaveable { mutableStateOf("6 мес.") }
    val last = periods.getValue(period).coerceAtMost(series.lastIndex)
    var selection by rememberSaveable(last, month) { mutableIntStateOf(last) }
    Section("Прогноз накоплений")
    Segments(periods.keys.toList(), period) { period = it }
    if (LocalPrivacy.current || last < 1) return
    // The first point is today's balance. The next is the end of the selected month.
    fun periodAt(i: Int) =
        timeline.getOrNull(i - 1)?.text("month")?.let(YearMonth::parse)
            ?: YearMonth.parse(month).plusMonths(i - 1L)
    val index = selection.coerceIn(0, last)
    val label = if (index == 0) "Сейчас" else periodAt(index).title()
    val value = amount(series[index])
    Row(
        Modifier.fillMaxWidth().padding(top = 14.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f), fontSize = 14.sp, color = c.onSurfaceVariant)
        Price(value, Modifier.widthIn(max = 175.dp), 17)
    }
    Box(Modifier.fillMaxWidth().padding(top = 12.dp).height(126.dp)) {
        Canvas(Modifier.matchParentSize().padding(horizontal = 10.dp, vertical = 10.dp)) {
            val visible = series.take(last + 1)
            val peak = visible.max().coerceAtLeast(1).toDouble()
            val low = visible.min().coerceAtMost(0).toDouble()
            fun point(k: Int) =
                Offset(
                    size.width * k / last,
                    (size.height * (peak - series[k]) / (peak - low)).toFloat(),
                )
            val dash = PathEffect.dashPathEffect(floatArrayOf(4.dp.toPx(), 4.dp.toPx()))
            for (j in 0..3) {
                val y = size.height * j / 3
                drawLine(
                    c.primary.copy(alpha = .24f),
                    Offset(0f, y),
                    Offset(size.width, y),
                    1.dp.toPx(),
                    pathEffect = dash,
                )
            }
            val curve =
                Path().apply {
                    moveTo(0f, point(0).y)
                    for (i in 1..last) lineTo(point(i).x, point(i).y)
                }
            drawPath(curve, c.primary, style = Stroke(2.5.dp.toPx()))
            curve.lineTo(size.width, size.height)
            curve.lineTo(0f, size.height)
            curve.close()
            if (manga)
                clipPath(curve) {
                    val step = 4.dp.toPx()
                    var x = 0f
                    while (x < size.width) {
                        var y = 0f
                        while (y < size.height) {
                            drawCircle(c.primary.copy(alpha = .48f), .85.dp.toPx(), Offset(x, y))
                            y += step
                        }
                        x += step
                    }
                }
            else
                drawPath(
                    curve,
                    Brush.verticalGradient(listOf(c.primary.copy(alpha = .23f), Color.Transparent)),
                )
            drawLine(
                c.secondary,
                point(index),
                Offset(point(index).x, size.height),
                1.dp.toPx(),
                pathEffect = dash,
            )
            for (i in 0..last) {
                val radius = if (i == index) 5.dp.toPx() else 3.dp.toPx()
                drawCircle(c.primary, radius + 1.dp.toPx(), point(i))
                drawCircle(
                    if (i == index) c.secondary else c.surface,
                    radius - 1.dp.toPx(),
                    point(i),
                )
            }
        }
        Slider(
            index.toFloat(),
            { selection = it.roundToInt().coerceIn(0, last) },
            Modifier.matchParentSize().semantics {
                contentDescription = "Месяц прогноза"
                stateDescription = "$label, $value"
            },
            // The graph draws the thumb and track. Keep slider input and accessibility.
            thumb = { Spacer(Modifier.size(20.dp)) },
            track = { Spacer(Modifier.fillMaxSize()) },
            valueRange = 0f..last.toFloat(),
            steps = last - 1,
        )
    }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 8.dp).padding(bottom = 14.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        for (i in 0..last step (if (last > 6) 2 else 1)) {
            val name =
                if (i == 0) "Сейчас"
                else periodAt(i).month.getDisplayName(TextStyle.SHORT, ru).take(3)
            Text(name, fontSize = 10.sp, lineHeight = 14.sp, color = c.onSurfaceVariant)
        }
    }
}

@Composable
internal fun GoalsScreen(state: DashboardState, open: Open) {
    val d = requireNotNull(state.dashboard)
    val current = d.serverDate.orEmpty().take(7)
    val series = requireNotNull(d.projection)
    val c = MaterialTheme.colorScheme
    Projection(d.month, series, state.raw.list("timeline"))
    series.getOrNull(12)?.let {
        Line("Прогноз на год", amount(it)) { open("Прогноз капитала", obj()) }
    }
    Line("Автокредит", d.book.loan_end.ifEmpty { "Указать график" }) {
        open("Автокредит", state.book)
    }
    Section("Мои цели")
    if (LocalManga.current) HorizontalDivider(thickness = 2.dp, color = c.onSurface)
    else HorizontalDivider()
    if (d.goals.isEmpty()) {
        Spacer(Modifier.height(12.dp))
        Caption("Добавьте цель и укажите, сколько хотите отложить.")
    }
    d.goals.forEach { r ->
        Row(
            Modifier.fillMaxWidth()
                .clickable { open("Цель", state.edit("goals", r.id)) }
                .padding(vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (!LocalPrivacy.current && r.amount > 0) {
                val percent = (r.balance * 100.0 / r.amount).toInt().coerceIn(0, 100)
                Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(
                        progress = { percent / 100f },
                        modifier = Modifier.fillMaxSize(),
                        color = c.secondary,
                        trackColor = c.outlineVariant,
                        strokeWidth = 3.dp,
                    )
                    Text("$percent%", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }
            Column(Modifier.weight(1f)) {
                Text(r.name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
                Caption(if (r.amount > 0) "Из " + amount(r.amount) else "Часть резерва")
            }
            Price(amount(r.balance), Modifier.widthIn(max = 138.dp), 15)
            Chevron(tint = c.onSurface)
        }
        HorizontalDivider()
    }
    if (d.month == current && !state.plan.optBoolean("closed"))
        Line("Мой резерв", amount(d.reserve)) { open("Мой резерв", obj()) }
    Line("Сверить счета", d.total?.let { amount(it) } ?: "Неизвестно") {
        open("Сверка счетов", obj())
    }
    Line("По целям", amount(d.allocated))
    if (d.unassigned < 0L)
        Line("Сверить разницу", amount(d.unassigned)) { open("Сверка счетов", obj()) }
    Action("Добавить цель") { open("Цель", obj()) }
    Section("Накопления")
    if (LocalManga.current) HorizontalDivider(thickness = 2.dp, color = c.onSurface)
    else HorizontalDivider()
    Line("Цель месяца", amount(d.target)) { open("Бюджет", state.plan) }
    Line("Чистые переводы", amount(d.saved)) { open("Переводы", obj()) }
    Line("В резерве", amount(d.reserve)) { open("Расчёт", obj()) }
    if (!state.raw.isNull("previous_capital"))
        Line("Накоплено ранее", amount(state.raw.getLong("previous_capital")))
}

@Composable
internal fun CapitalForecast(d: JSONObject) {
    val projection = d.getJSONArray("projection")
    for (i in listOf(3, 6, 12)) {
        if (!projection.isNull(i)) Line("Через $i мес.", amount(projection.getLong(i)))
    }
    if (!d.isNull("previous_capital"))
        Line("Ранее накоплено", amount(d.getLong("previous_capital")))
    d.list("timeline").forEachIndexed { index, row ->
        if (!projection.isNull(index + 1)) {
            val label =
                YearMonth.parse(row.text("month")).title() +
                    if (row.optBoolean("final_loan")) " · последний взнос" else ""
            Line(
                label,
                amount(projection.getLong(index + 1)),
                "Пополнение " +
                    amount(row.optLong("deposit")) +
                    " · покупки " +
                    amount(row.optLong("purchases")),
            )
        }
    }
}
