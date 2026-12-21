package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.LastBaseline
import androidx.compose.ui.layout.layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import java.time.YearMonth
import java.time.format.TextStyle

internal fun ApiContract.LoanHint.summary(): String =
    when (percent) {
        null -> "На досрочный взнос отложено ${money(saved)}"
        100 -> "На досрочный взнос собрано 100% — цель достигнута"
        else -> "На досрочный взнос собрано $percent%"
    }

internal fun ApiContract.CardHint.summary(accounts: List<ApiContract.Account>): String {
    val cards =
        if (accounts.count { it.kind != "saving" && it.kind != "cash" } > 1) "На картах"
        else "На карте"
    val savings =
        if (accounts.count { it.kind == "saving" } > 1) "С накопительных счетов"
        else "С накопительного"
    return "$cards ${money(card)}. $savings можно перевести до ${money(available)}, сохранив резерв."
}

internal fun ApiContract.CategoryHint.summary(): String {
    val direction = if (percent > 0) "больше" else "меньше"
    return "«$category» — на ${kotlin.math.abs(percent)}% $direction обычного"
}

internal fun ApiContract.PaydayHint.summary(): String =
    when {
        remaining < 0 -> "При таком темпе к зарплате не хватит ${money(-remaining)}"
        remaining == 0L -> "При таком темпе к зарплате свободных денег не останется"
        else -> "При таком темпе к зарплате останется ${money(remaining)}"
    }

@Composable
private fun Callout(
    compact: Boolean,
    separate: Boolean = false,
    tail: Boolean = true,
    click: (() -> Unit)? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val shape = if (manga) RoundedCornerShape(2.dp) else controlShape()
    val bg = if (separate) c.surfaceVariant else c.surface
    val outside =
        if (separate) Modifier.padding(top = 10.dp)
        else
            Modifier.layout { measurable, constraints ->
                val child = measurable.measure(constraints)
                val overlap = (if (compact) 19.dp else 15.dp).roundToPx()
                layout(child.width, (child.height - overlap).coerceAtLeast(0)) {
                    child.place(0, -overlap)
                }
            }
    val frame =
        if (separate) Modifier
        else if (manga)
            Modifier.printShadow(if (c.surface.luminance() < .5f) Color.Black else c.onSurface)
                .border(2.dp, c.onSurface, shape)
                .drawWithContent {
                    drawContent()
                    if (tail) {
                        val x = size.width * .79f
                        val path =
                            Path().apply {
                                moveTo(x - 25.dp.toPx(), 1.dp.toPx())
                                lineTo(x, -17.dp.toPx())
                                lineTo(x - 9.dp.toPx(), 1.dp.toPx())
                            }
                        drawPath(path, bg)
                        drawPath(
                            path,
                            c.onSurface,
                            style = androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx()),
                        )
                    }
                }
        else Modifier.shadow(6.dp, shape)
    Box(
        Modifier.fillMaxWidth().padding(horizontal = if (separate) 0.dp else 9.dp),
        contentAlignment = if (compact) Alignment.CenterEnd else Alignment.Center,
    ) {
        Row(
            outside
                .then(if (compact) Modifier.widthIn(max = 260.dp) else Modifier.fillMaxWidth())
                .then(frame)
                .clip(shape)
                .background(bg)
                .then(if (click != null) Modifier.clickable(onClick = click) else Modifier)
                .padding(horizontal = 14.dp, vertical = if (compact) 8.dp else 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            content = content,
        )
    }
}

@Composable
internal fun Shortfall(status: DayStatus, open: Open, show: Boolean) {
    val risk = status.gap ?: return
    val c = MaterialTheme.colorScheme
    Callout(compact = false, tail = show, click = { open("По дням", obj()) }) {
        Icon(painterResource(R.drawable.alert), null, Modifier.size(20.dp), c.error)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(status.label, fontSize = 14.sp, lineHeight = 19.sp, fontWeight = FontWeight.Bold)
            Text(
                "${dateLabel(risk.date)} не хватит ${amount(risk.amount)} даже без новых покупок. Проверить платежи",
                fontSize = 12.sp,
                lineHeight = 17.sp,
                color = c.secondary,
                fontWeight = FontWeight.SemiBold,
            )
        }
        Chevron(tint = c.secondary)
    }
}

@Composable
internal fun MascotStatus(d: ApiContract.Dashboard, status: String, separate: Boolean) {
    val compact =
        d.cardHint == null && d.paydayHint == null && d.loanHint == null && d.categoryHint == null
    if (compact && separate) return
    Callout(compact, separate) {
        Icon(
            painterResource(R.drawable.message),
            null,
            Modifier.size(17.dp),
            MaterialTheme.colorScheme.secondary,
        )
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(status, fontWeight = FontWeight.Bold, fontSize = 13.sp, lineHeight = 18.sp)
            d.cardHint?.let { hint -> Text(hint.summary(d.book.accounts), fontSize = 15.sp) }
            d.paydayHint?.let { hint ->
                Text(hint.summary(), fontSize = 15.sp)
                Caption(
                    "В среднем за ${hint.days} дней — ${amount(hint.average)} в день. Остаток без резерва."
                )
            }
            d.loanHint?.let { hint ->
                Text(hint.summary(), fontSize = 15.sp)
                if (hint.percent == null) {
                    Caption("Укажите сумму взноса в «Цели → На кредит».")
                } else {
                    Progress(hint.percent / 100f)
                    val left = hint.target - hint.saved
                    Caption(
                        if (left > 0)
                            "${amount(hint.saved)} из ${amount(hint.target)} · Осталось ${amount(left)}"
                        else "Накоплено ${amount(hint.saved)} при цели ${amount(hint.target)}"
                    )
                }
            }
            d.categoryHint?.let { hint ->
                val days = if (hint.days == 1) "1" else "1–${hint.days}"
                val month = YearMonth.parse(d.month).month.getDisplayName(TextStyle.FULL, ru)
                Text(hint.summary(), fontSize = 15.sp)
                Caption(
                    "$days $month · ${amount(hint.amount)}. " +
                        "Среднее за те же дни (${hint.months} мес.) — ${amount(hint.average)}."
                )
            }
        }
    }
}

@Composable
internal fun Progress(fraction: Float, color: Color = MaterialTheme.colorScheme.primary) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    Canvas(
        Modifier.fillMaxWidth()
            .height(7.dp)
            .clip(if (manga) RectangleShape else CircleShape)
            .background(c.surfaceVariant)
    ) {
        val width = size.width * fraction.coerceIn(0f, 1f)
        if (width <= 0f) return@Canvas
        val bar = Size(width, size.height)
        if (manga) {
            drawRect(c.onSurface, size = bar)
            var x = 0f
            while (x + 4.dp.toPx() < width) {
                drawLine(
                    c.surface,
                    Offset(x, size.height),
                    Offset(x + 4.dp.toPx(), 0f),
                    1.dp.toPx(),
                )
                x += 6.dp.toPx()
            }
        } else drawRoundRect(color, size = bar, cornerRadius = CornerRadius(size.height / 2))
    }
}

@Composable
internal fun BudgetOverview(
    d: ApiContract.Dashboard,
    q: ApiContract.DayBudget,
    gap: ApiContract.Shortage?,
    canEdit: Boolean,
    open: Open,
) {
    val c = MaterialTheme.colorScheme
    fun accounts() = open("Сверка счетов", obj())
    fun calculation() = open("Расчёт", obj())

    @Composable
    fun RowScope.metric(label: String, value: String, click: () -> Unit) {
        Column(
            Modifier.weight(1f)
                .alignBy(LastBaseline)
                .heightIn(min = 48.dp)
                .clickable(onClick = click)
                .padding(vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(label, fontSize = 13.sp, lineHeight = 17.sp, color = c.onSurfaceVariant)
            Price(value, size = 17)
        }
    }

    Column(Modifier.fillMaxWidth().padding(start = 2.dp, end = 2.dp, top = 13.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            metric("На картах", d.card?.let { amount(it) } ?: "Неизвестно", ::accounts)
            metric("На накопительных", amount(d.capital), ::accounts)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            metric("Резерв на кредит", amount(d.loanReserve)) {
                if (canEdit) open("Мой резерв", obj()) else calculation()
            }
            metric("Обязательные платежи", amount(q.pending), ::calculation)
        }
        val hidden = LocalPrivacy.current
        if (hidden || gap == null || q.balance != -gap.amount) {
            HorizontalDivider(Modifier.padding(top = 4.dp))
            Row(
                Modifier.fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .clickable(onClick = ::calculation)
                    .padding(vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    if (d.salary == null) "Доступно до конца месяца" else "Доступно до зарплаты",
                    Modifier.weight(1f),
                    fontSize = 13.sp,
                    lineHeight = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                )
                Price(
                    amount(q.balance),
                    Modifier.widthIn(max = 150.dp),
                    16,
                    if (q.balance < 0 && !hidden) c.error else c.onSurface,
                )
                Chevron()
            }
        }
    }
}

@Composable
internal fun DayMeter(
    q: ApiContract.DayBudget,
    status: DayStatus?,
    showLabel: Boolean,
    knownBalances: Boolean,
    open: Open,
) {
    val c = MaterialTheme.colorScheme
    val hidden = LocalPrivacy.current
    val gap = status?.gap
    if (hidden || q.limit > 0 || q.spent != 0L || gap == null) {
        Column(
            Modifier.fillMaxWidth().clickable { open("Расчёт", obj()) }.padding(vertical = 13.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    buildAnnotatedString {
                        append("Потрачено ")
                        withStyle(SpanStyle(color = c.onSurface, fontWeight = FontWeight.Bold)) {
                            append(amount(q.spent))
                        }
                        append(" из ")
                        withStyle(SpanStyle(color = c.onSurface, fontWeight = FontWeight.Bold)) {
                            append(amount(q.limit))
                        }
                    },
                    Modifier.weight(1f),
                    fontSize = 13.sp,
                    lineHeight = 17.sp,
                    color = c.onSurfaceVariant,
                )
                if (!hidden)
                    Text(
                        "${q.usage}%",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        lineHeight = 17.sp,
                    )
            }
            if (!hidden) {
                val color =
                    when {
                        gap != null -> c.error
                        q.over > 0 -> Color(0xFFD6A53C)
                        else -> Color(0xFF299C83)
                    }
                Progress(q.usage / 100f, color)
                if (showLabel && status != null && gap == null)
                    Text(status.label, fontWeight = FontWeight.Bold)
                if (q.over > 0) {
                    Caption("Сегодня потрачено на ${amount(q.over)} больше плана.")
                    status?.tomorrow?.let {
                        Text(it, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        if (knownBalances && q.pending > 0)
                            Caption("По прогнозу на обязательные платежи хватит.")
                    }
                }
            }
        }
    }
}
