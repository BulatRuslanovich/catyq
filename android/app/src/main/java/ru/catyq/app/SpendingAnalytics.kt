package ru.catyq.app

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import kotlin.math.*
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

private fun monthLabel(m: String) =
    YearMonth.parse(m).format(DateTimeFormatter.ofPattern("LLLL yyyy", ru))

private fun signed(n: Long) = (if (n > 0) "+" else "") + money(n)

private fun share(n: Long, total: Long) = String.format(ru, "%.1f %%", n * 100.0 / total)

@Composable
internal fun SpendingAnalytics(d: JSONObject, vm: Model, open: Open) {
    val month = d.text("month")
    var compare by remember(month) { mutableStateOf(YearMonth.parse(month).minusMonths(1)) }
    var attempt by remember { mutableIntStateOf(0) }
    Caption("Выбранный месяц · " + monthLabel(month))
    val activity = androidx.activity.compose.LocalActivity.current as? MainActivity
    if (activity != null && month <= d.text("server_date").take(7)) {
        Line("Сохранить отчёт за месяц", "PDF") { activity.saveReport(month) }
    }
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        TextButton(
            { compare = compare.minusMonths(1) },
            enabled = compare > YearMonth.of(1900, 1),
        ) {
            Text("‹", Modifier.semantics { contentDescription = "Предыдущий месяц" })
        }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            Caption("Сравнить с периодом")
            Heading(monthLabel(compare.toString()), size = 16)
        }
        TextButton(
            { compare = compare.plusMonths(1) },
            enabled = compare < YearMonth.of(2200, 12),
        ) {
            Text("›", Modifier.semantics { contentDescription = "Следующий месяц" })
        }
    }
    key(month, compare, attempt, d.optLong("version"), d.text("server_date")) {
        var report by remember { mutableStateOf<ApiContract.Comparison?>(null) }
        var failed by remember { mutableStateOf(false) }
        LaunchedEffect(Unit) {
            try {
                report = vm.comparison(month, compare.toString())
            } catch (e: Exception) {
                if (e is CancellationException) throw e
                failed = true
            }
        }
        if (failed) {
            Caption("Не удалось загрузить отчёт")
            Action("Повторить") { attempt++ }
        } else if (report == null) LinearProgressIndicator(Modifier.fillMaxWidth())
        report?.let { result ->
            val a = result.selected
            val b = result.comparison
            val change = a.gross - b.gross
            val peak = a.daily.max()
            val dark = MaterialTheme.colorScheme.surface.luminance() < .5f
            val first =
                if (LocalManga.current) {
                    if (dark) Color(0xffff8974) else Color(0xffbc3528)
                } else MaterialTheme.colorScheme.primary
            val second = if (dark) Color(0xff5accbd) else Color(0xff087c73)
            Surface(
                Modifier.fillMaxWidth(),
                shape = panelShape(),
                color = MaterialTheme.colorScheme.surfaceVariant,
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Caption("Расходы · 1–${a.daily.size} · " + monthLabel(month))
                    Heading(amount(a.gross), size = 30)
                    Text(
                        when {
                            !b.activity -> "В месяце сравнения нет трат"
                            change == 0L -> "Без изменений"
                            else ->
                                signed(change) +
                                    if (b.gross > 0) " (" + share(abs(change), b.gross) + ")"
                                    else ""
                        },
                        color = if (change < 0) second else LocalContentColor.current,
                    )
                    HorizontalDivider()
                    Row(Modifier.fillMaxWidth()) {
                        Column(Modifier.weight(1f)) {
                            Caption("В среднем в день")
                            Heading(amount(a.gross / a.daily.size), size = 16)
                        }
                        if (peak > 0)
                            Column(Modifier.weight(1f)) {
                                Caption(
                                    "Пик · " +
                                        dateLabel(
                                            YearMonth.parse(month)
                                                .atDay(a.daily.indexOf(peak) + 1)
                                                .toString()
                                        )
                                )
                                Heading(amount(peak), size = 16)
                            }
                    }
                }
            }
            if (a.partial || b.partial)
                Caption("Неполный учёт. Показаны только записанные операции.")
            if (a.activity || b.activity) {
                Trend(a, b, first, second)
                Categories(a, first, second)
            } else {
                Section("Пока нет расходов")
                Caption("Добавьте покупку или загрузите выписку, чтобы увидеть график.")
            }
            Merchants(a, second)
            CapitalChart(result.history, first, second)
            Section("Сравнение месяцев")
            Caption(
                "1–${a.daily.size} · ${monthLabel(month)} / 1–${b.daily.size} · ${monthLabel(b.month)}"
            )
            @Composable
            fun metric(name: String, current: Long, previous: Long) {
                Line(name, signed(current - previous), amount(current) + " / " + amount(previous))
            }
            metric("Получено", a.received, b.received)
            metric("Расходы", a.gross, b.gross)
            metric("Средний чек", a.average, b.average)
            metric("Итог", a.result, b.result)
            metric("Накопления", a.saved, b.saved)
            val names = a.spent.keys + b.spent.keys
            names
                .sortedByDescending { abs((a.spent[it] ?: 0L) - (b.spent[it] ?: 0L)) }
                .forEach { metric(it, a.spent[it] ?: 0L, b.spent[it] ?: 0L) }
            val large =
                remember(d, a) {
                    d.list("rows")
                        .filter {
                            it.text("kind") == "expense" &&
                                it.text("date").takeLast(2).toInt() <= a.daily.size
                        }
                        .sortedBy { it.getLong("amount") }
                        .take(5)
                }
            if (large.isNotEmpty()) Section("Крупные покупки")
            large.forEach { t ->
                Line(t.text("name"), amount(t.getLong("amount")), dateLabel(t.text("date"))) {
                    open("Операция", t)
                }
            }
        }
    }
}

@Composable
private fun Trend(
    a: ApiContract.SpendingPeriod,
    b: ApiContract.SpendingPeriod,
    first: Color,
    second: Color,
) {
    Section("Динамика расходов")
    var mode by remember { mutableStateOf("Итого") }
    val daily = mode != "Итого"
    val count = max(a.daily.size, b.daily.size)
    var day by remember { mutableIntStateOf(count - 1) }
    Choices(listOf("Итого", "По дням", "Календарь"), mode) {
        mode = it
        if (it == "Календарь") day = day.coerceAtMost(a.daily.lastIndex)
    }
    val values =
        remember(a, b, daily) {
            listOf(a, b).map {
                if (daily) it.daily else it.daily.runningFold(0L, Long::plus).drop(1)
            }
        }
    val colors = listOf(first, second)
    Row(Modifier.fillMaxWidth()) {
        listOf(a, b).forEachIndexed { i, p ->
            Column(Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(9.dp).background(colors[i], CircleShape))
                    Spacer(Modifier.width(5.dp))
                    Caption(monthLabel(p.month))
                }
                Heading(values[i].getOrNull(day)?.let { amount(it) } ?: "—", size = 16)
            }
        }
    }
    if (mode == "Календарь") {
        SpendingCalendar(a, first, second, day) { day = it }
        Caption("${day+1} число · с учётом возвратов")
        return
    }
    val grid = MaterialTheme.colorScheme.outlineVariant
    val high = max(0L, values.maxOf { it.max() })
    val low = min(0L, values.minOf { it.min() })
    Canvas(
        Modifier.fillMaxWidth()
            .height(166.dp)
            .semantics { contentDescription = "Динамика расходов за два месяца" }
            .pointerInput(count) {
                detectTapGestures {
                    day = (it.x * count / size.width).toInt().coerceIn(0, count - 1)
                }
            }
    ) {
        val step = size.width / count
        fun x(i: Int) = (i + .5f) * step
        fun y(n: Long) =
            9.dp.toPx() +
                (size.height - 18.dp.toPx()) * (high - n).toFloat() / (high - low).coerceAtLeast(1)
        listOf(low, high, 0L, (high + low) / 2).distinct().forEach { n ->
            drawLine(
                grid,
                Offset(0f, y(n)),
                Offset(size.width, y(n)),
                if (n == 0L) 1.5.dp.toPx() else 1.dp.toPx(),
            )
        }
        drawLine(grid, Offset(x(day), 0f), Offset(x(day), size.height), 1.dp.toPx())
        for (i in 1 downTo 0) {
            val series = values[i]
            if (daily) {
                series.forEachIndexed { j, n ->
                    val left = x(j) + if (i == 0) -.4f * step else .03f * step
                    drawRect(
                        colors[i],
                        Offset(left, min(y(n), y(0))),
                        Size(.37f * step, abs(y(n) - y(0))),
                        alpha = if (j == day) 1f else .78f,
                    )
                }
            } else {
                val path = Path()
                series.forEachIndexed { j, n ->
                    if (j == 0) path.moveTo(x(j), y(n)) else path.lineTo(x(j), y(n))
                }
                drawPath(
                    path,
                    colors[i],
                    style =
                        Stroke(
                            width = 2.5.dp.toPx(),
                            pathEffect =
                                if (i == 1)
                                    PathEffect.dashPathEffect(
                                        floatArrayOf(5.dp.toPx(), 4.dp.toPx())
                                    )
                                else null,
                        ),
                )
                if (i == 0) {
                    path.lineTo(x(series.lastIndex), y(0))
                    path.lineTo(x(0), y(0))
                    path.close()
                    drawPath(
                        path,
                        Brush.verticalGradient(listOf(first.copy(alpha = .2f), Color.Transparent)),
                    )
                }
                series.getOrNull(day)?.let {
                    drawCircle(colors[i], 4.dp.toPx(), Offset(x(day), y(it)))
                }
            }
        }
    }
    if (count > 1)
        Slider(
            value = day.toFloat(),
            onValueChange = { day = it.roundToInt() },
            valueRange = 0f..(count - 1).toFloat(),
            steps = count - 2,
            modifier =
                Modifier.semantics {
                    contentDescription = "День сравнения"
                    stateDescription = "${day+1} число"
                },
        )
    Caption((if (daily) "${day+1} число" else "С 1 по ${day+1} число") + " · с учётом возвратов")
}

@Composable
private fun Categories(a: ApiContract.SpendingPeriod, first: Color, second: Color) {
    val entries = a.spent.filterValues { it > 0 }.toList().sortedByDescending { it.second }
    if (entries.isEmpty()) return
    Section("Куда ушли деньги")
    val total = entries.sumOf { it.second }
    val groups =
        entries.take(5) +
            if (entries.size > 5) listOf("Остальные" to entries.drop(5).sumOf { it.second })
            else emptyList()
    val colors =
        listOf(
            first,
            second,
            Color(0xffd69021),
            Color(0xff8c62c7),
            Color(0xff3797d5),
            MaterialTheme.colorScheme.outline,
        )
    Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
        Canvas(Modifier.padding(12.dp).size(146.dp)) {
            var angle = -90f
            groups.forEachIndexed { i, (_, n) ->
                val sweep = 360f * n / total
                drawArc(
                    colors[i],
                    angle,
                    if (groups.size > 1) max(.1f, sweep - 2) else sweep,
                    false,
                    style = Stroke(21.dp.toPx()),
                )
                angle += sweep
            }
        }
        Column(Modifier.width(111.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Heading(share(entries.first().second, total), size = 22)
            Text(entries.first().first, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    groups.forEachIndexed { i, (name, n) ->
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(10.dp).background(colors[i], CircleShape))
            Spacer(Modifier.width(9.dp))
            Box(Modifier.weight(1f)) { Line(name, amount(n), share(n, total)) }
        }
    }
    if (a.spent.any { it.value < 0 })
        Caption("Доли рассчитаны по категориям с положительными расходами.")
}

@Composable
private fun SpendingCalendar(
    a: ApiContract.SpendingPeriod,
    first: Color,
    second: Color,
    day: Int,
    select: (Int) -> Unit,
) {
    val offset = YearMonth.parse(a.month).atDay(1).dayOfWeek.value - 1
    val peak = a.daily.max().coerceAtLeast(1)
    val shape = RoundedCornerShape(8.dp)
    Row(Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        listOf("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс").forEach {
            Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { Caption(it) }
        }
    }
    for (week in 0..(a.daily.lastIndex + offset) / 7) {
        Row(Modifier.fillMaxWidth()) {
            repeat(7) { col ->
                val i = week * 7 + col - offset
                val value = a.daily.getOrNull(i)
                if (value == null) Spacer(Modifier.weight(1f))
                else {
                    val tint =
                        when {
                            value < 0 -> second.copy(alpha = .25f)
                            value == 0L -> MaterialTheme.colorScheme.surfaceVariant
                            else -> first.copy(alpha = .1f + .42f * sqrt(value.toFloat() / peak))
                        }
                    Box(
                        Modifier.weight(1f)
                            .height(48.dp)
                            .padding(2.dp)
                            .background(tint, shape)
                            .then(if (day == i) Modifier.border(2.dp, first, shape) else Modifier)
                            .semantics {
                                selected = i == day
                                contentDescription = "${i+1} число · ${money(value)}"
                            }
                            .clickable { select(i) },
                        contentAlignment = Alignment.Center,
                    ) {
                        Text((i + 1).toString())
                    }
                }
            }
        }
    }
    Caption("Чем ярче цвет, тем больше расходы. Бирюзовый — возвраты превысили траты.")
}

@Composable
private fun Merchants(a: ApiContract.SpendingPeriod, color: Color) {
    if (a.merchants.isEmpty()) return
    var all by remember { mutableStateOf(false) }
    Section("Места покупок")
    Caption("По названию операции, с учётом возвратов · 1–${a.daily.size} число")
    a.merchants.take(if (all) 10 else 5).forEachIndexed { index, item ->
        Line("${index+1}  ${item.name}", amount(item.amount), "Покупок · ${item.count}")
        LinearProgressIndicator(
            progress = { item.amount.toFloat() / a.merchants.first().amount },
            modifier = Modifier.fillMaxWidth(),
            color = color,
        )
    }
    if (a.merchants.size > 5)
        TextButton({ all = !all }) {
            Text(if (all) "Свернуть" else "Показать все ${a.merchants.size}")
        }
}

@Composable
private fun CapitalChart(history: List<ApiContract.CapitalPoint>, first: Color, second: Color) {
    Section("Динамика капитала")
    if (history.isEmpty()) {
        Caption("Здесь появятся остатки после первой сверки счетов.")
        return
    }
    var index by remember(history) { mutableIntStateOf(history.lastIndex) }
    val point = history[index]
    Caption(monthLabel(point.month) + " · " + dateLabel(point.date))
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Caption("Все счета")
            Text(amount(point.total), color = first)
        }
        Column(Modifier.weight(1f)) {
            Caption("Из них накопления")
            Text(amount(point.capital), color = second)
        }
    }
    val numbers = history.flatMap { listOf(it.total, it.capital) }
    val high = max(0L, numbers.max())
    val low = min(0L, numbers.min())
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
        history.forEachIndexed { i, v ->
            Column(
                Modifier.weight(1f)
                    .widthIn(max = 80.dp)
                    .background(
                        if (i == index) MaterialTheme.colorScheme.surfaceVariant
                        else Color.Transparent,
                        panelShape(),
                    )
                    .clickable { index = i }
                    .semantics {
                        contentDescription =
                            monthLabel(v.month) +
                                " · " +
                                money(v.total) +
                                " · накопления " +
                                money(v.capital)
                        selected = i == index
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Canvas(Modifier.fillMaxWidth().height(118.dp).padding(vertical = 6.dp)) {
                    fun y(n: Long) = size.height * (high - n).toFloat() / max(1L, high - low)
                    fun bar(n: Long, x: Float, c: Color) {
                        drawRect(
                            c.copy(alpha = if (i == index) 1f else .62f),
                            Offset(x * size.width, min(y(0), y(n))),
                            Size(size.width * .34f, abs(y(n) - y(0))),
                        )
                    }
                    bar(v.total, .14f, first)
                    bar(v.capital, .52f, second)
                }
                Caption(v.month.takeLast(2))
            }
        }
    }
    if (index > 0)
        Caption(
            "Изменение с " +
                monthLabel(history.first().month) +
                " · " +
                signed(point.total - history.first().total)
        )
    Caption("Остатки за последние 12 месяцев. Долги не вычитаются.")
    if (history.any { it.partial }) Caption("Для части периода известны не все остатки.")
}
