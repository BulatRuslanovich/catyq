package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.*
import java.time.YearMonth
import java.time.format.TextStyle

@Composable internal fun panelShape() = RoundedCornerShape(if (LocalManga.current) 9.dp else 21.dp)

@Composable
internal fun DashboardCard(hero: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = panelShape()
    val ink = hero && LocalManga.current
    val shadow =
        if (ink)
            Modifier.padding(end = 2.dp, bottom = 3.dp).drawBehind {
                drawRoundRect(
                    c.onSurface,
                    Offset(2.dp.toPx(), 3.dp.toPx()),
                    size,
                    CornerRadius(9.dp.toPx()),
                )
            }
        else Modifier
    Surface(
        shadow.fillMaxWidth(),
        shape = shape,
        color = c.surface,
        border =
            when {
                ink -> BorderStroke(1.5.dp, c.onSurface)
                hero -> null
                else -> BorderStroke(1.dp, c.outlineVariant)
            },
    ) {
        Column(content = content)
    }
}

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
internal fun MascotStatus(d: ApiContract.Dashboard, status: String) {
    Column(
        Modifier.fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(status, fontWeight = FontWeight.Bold, fontSize = 14.sp)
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

@Composable
private fun Progress(fraction: Float, color: Color = MaterialTheme.colorScheme.primary) {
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
                .heightIn(min = 48.dp)
                .clickable(onClick = click)
                .padding(vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(label, fontSize = 13.sp, lineHeight = 17.sp, color = c.onSurfaceVariant)
            Text(value, fontSize = 16.sp, lineHeight = 20.sp, fontWeight = FontWeight.Bold)
        }
    }

    if (LocalManga.current) HorizontalDivider(color = c.onSurface)
    Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            metric("На картах", d.card?.let { amount(it) } ?: "Неизвестно", ::accounts)
            metric("На накопительных", amount(d.capital), ::accounts)
        }
        HorizontalDivider()
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            metric("Резерв на кредит", amount(d.loanReserve)) {
                if (canEdit) open("Мой резерв", obj()) else calculation()
            }
            metric("Обязательные платежи", amount(q.pending), ::calculation)
        }
        HorizontalDivider()
        Line(
            if (d.salary == null) "Доступно до конца месяца" else "Доступно до зарплаты",
            amount(q.balance),
            click = ::calculation,
        )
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
            Modifier.fillMaxWidth().clickable { open("Расчёт", obj()) }.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "Потрачено " + amount(q.spent) + " из " + amount(q.limit),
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
    if (!hidden)
        gap?.let {
            Row(
                Modifier.fillMaxWidth()
                    .background(c.errorContainer)
                    .clickable { open("По дням", obj()) }
                    .padding(15.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Icon(
                    painterResource(R.drawable.alert),
                    null,
                    Modifier.size(20.dp),
                    c.onErrorContainer,
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        status.label,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.Bold,
                        color = c.onErrorContainer,
                    )
                    Text(
                        "${dateLabel(it.date)} не хватит ${amount(it.amount)} даже без новых покупок. Проверить платежи",
                        fontSize = 13.sp,
                        lineHeight = 18.sp,
                        color = c.onErrorContainer,
                    )
                }
                Icon(
                    painterResource(R.drawable.down),
                    null,
                    Modifier.size(17.dp).rotate(-90f),
                    c.onErrorContainer,
                )
            }
        }
}

@Composable
private fun Expandable(
    title: String,
    icon: Int,
    total: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 56.dp)
            .semantics { stateDescription = if (expanded) "Развёрнуто" else "Свёрнуто" }
            .clickable { expanded = !expanded }
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(painterResource(icon), null, Modifier.size(20.dp), c.primary)
        Text(
            title,
            Modifier.weight(1f),
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            lineHeight = 19.sp,
        )
        Text(total, Modifier.widthIn(max = 158.dp), fontSize = 16.sp, fontWeight = FontWeight.Bold)
        Icon(
            painterResource(R.drawable.down),
            null,
            Modifier.size(17.dp).rotate(if (expanded) 180f else 0f),
            c.onSurfaceVariant,
        )
    }
    if (expanded)
        Column(Modifier.padding(start = 16.dp, end = 16.dp, bottom = 12.dp), content = content)
}

@Composable
private fun SectionLink(title: String, link: String, action: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().padding(top = 10.dp, bottom = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Heading(title, Modifier.weight(1f), 20)
        TextButton(action, contentPadding = PaddingValues(horizontal = 3.dp)) {
            Text(
                link + "  →",
                color = MaterialTheme.colorScheme.secondary,
                fontWeight = FontWeight.SemiBold,
                fontSize = 13.sp,
            )
        }
    }
}

@Composable
private fun Payment(name: String, date: String, value: Long?, income: Boolean, action: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val dark = c.surface.luminance() < .5f
    val manga = LocalManga.current
    val icon =
        when {
            income -> R.drawable.banknote
            name.contains("интернет", true) || name.contains("связь", true) -> R.drawable.wifi
            name.contains("авто", true) || name.contains("кредит", true) -> R.drawable.car
            name.contains("коммун", true) || name.contains("дом", true) -> R.drawable.building
            else -> R.drawable.wallet
        }
    val tint =
        when {
            manga -> c.onSurface
            income -> Color(if (dark) 0xff73d8b7 else 0xff147965)
            icon == R.drawable.wifi -> Color(if (dark) 0xffffc381 else 0xffac5d13)
            icon == R.drawable.building -> Color(if (dark) 0xffc0aaff else 0xff7851c5)
            else -> c.primary
        }
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 66.dp)
            .clickable(onClick = action)
            .padding(vertical = 9.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(11.dp),
    ) {
        Box(
            Modifier.size(37.dp)
                .clip(if (manga) CircleShape else RoundedCornerShape(14.dp))
                .background(if (manga) c.surfaceVariant else tint.copy(alpha = .11f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(painterResource(icon), null, Modifier.size(20.dp), tint)
        }
        Column(Modifier.weight(1f)) {
            Text(name, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, lineHeight = 18.sp)
            Text(dateLabel(date), fontSize = 12.sp, lineHeight = 17.sp, color = c.onSurfaceVariant)
        }
        if (value != null)
            Text(
                (if (income && !LocalPrivacy.current) "+" else "") + amount(value),
                Modifier.widthIn(max = 140.dp),
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
                color = if (income) tint else c.onSurface,
            )
    }
    HorizontalDivider()
}

@Composable
internal fun DaySummary(d: ApiContract.Dashboard, vm: Model, open: Open, navigate: (Int) -> Unit) {
    val q = d.dayBudget
    val hidden = LocalPrivacy.current
    fun accounts() = open("Сверка счетов", obj())
    if (!hidden)
        q?.late?.forEach { e ->
            Line(e.name, dateLabel(e.date), "Подтвердите доход или перенесите дату") {
                vm.visit(e.date.take(7), e.id, open)
            }
        }
    if (q == null)
        DashboardCard {
            Expandable(
                "На счетах",
                R.drawable.wallet,
                d.total?.let { amount(it) } ?: "Нет данных",
            ) {
                Line("На картах", d.card?.let { amount(it) } ?: "Неизвестно", click = ::accounts)
                Line("На накопительных", amount(d.capital), click = ::accounts)
                Line("Из них в резерве", amount(d.reserve), click = ::accounts)
                Line("В том числе на кредит", amount(d.loanReserve), click = ::accounts)
            }
        }
    if (!hidden && q != null && q.transfer > 0)
        Line("С накопительного на траты сегодня", amount(q.transfer), click = ::accounts)
    if (d.unknownAccounts > 0)
        Line("Учтены только известные остатки", "Сверить", click = ::accounts)
    if (q == null) {
        Action("Запланировать") { open("Событие", obj()) }
        return
    }
    if (d.salary == null)
        Line("Пока считаем до конца месяца", "Указать дату", "Введите дату и сумму зарплаты") {
            if (
                d.month == d.serverDate?.take(7) &&
                    vm.state.value?.plan?.optBoolean("closed") == false
            )
                open("Ближайшая зарплата", obj())
            else open("Бюджет", requireNotNull(vm.state.value).plan)
        }
    if (!hidden && q.expected > 0) {
        q.events
            .filter { it.amount > 0 }
            .forEach { e ->
                Line("В расчёте · " + e.name, amount(e.amount), "Ожидается " + dateLabel(e.date)) {
                    vm.visit(e.date.take(7), e.id, open)
                }
            }
        Caption("Без поступлений — " + amount(q.without_income) + " в день")
    }
    SectionLink("Ближайшие события", "Весь план") { navigate(2) }
    DashboardCard {
        Column(Modifier.padding(horizontal = 16.dp)) {
            q.events.take(4).forEach { e ->
                Payment(e.name, e.date, kotlin.math.abs(e.amount), e.amount > 0) {
                    vm.visit(e.date.take(7), e.id, open)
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
                Payment("Зарплата", date, salary?.left, true) {
                    vm.visit(date.take(7), salary?.id.orEmpty(), open)
                }
            }
            if (q.events.isEmpty() && d.salary == null) Line("Нет предстоящих платежей")
            TextButton({ open("Событие", obj()) }, Modifier.fillMaxWidth()) {
                Text(
                    "＋  Запланировать",
                    color = MaterialTheme.colorScheme.secondary,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
    Spacer(Modifier.height(15.dp))
    DashboardCard {
        Expandable(
            if (d.salary == null) "До конца месяца" else "До зарплаты",
            R.drawable.calendar,
            amount(q.balance),
        ) {
            Line("На счетах", d.total?.let { amount(it) } ?: "Нет данных", click = ::accounts)
            Line("Из них в резерве", amount(d.reserve), click = ::accounts)
            Line("Обязательные платежи", amount(q.pending)) { open("Расчёт", obj()) }
            Line("Доступно сейчас", amount(q.available)) { open("Расчёт", obj()) }
            Line("Ожидается", amount(q.expected)) { open("Расчёт", obj()) }
            Line("Бюджет на период", amount(q.balance)) { open("Расчёт", obj()) }
            Line("Останется с резервом", amount(q.projected)) { open("По дням", obj()) }
            Line("По дням") { open("По дням", obj()) }
        }
    }
}

@Composable
internal fun MonthlySummary(state: DashboardState, open: Open) {
    val d = requireNotNull(state.dashboard)
    val month = YearMonth.parse(d.month).month.getDisplayName(TextStyle.FULL_STANDALONE, ru)
    SectionLink("За $month", "Сверить месяц") { open("Сверка месяца", state.plan) }
    DashboardCard {
        Expandable("Расходы", R.drawable.basket, amount(requireNotNull(d.gross))) {
            Line("Аналитика расходов") { open("Отчёты", obj()) }
            Line("Сверх плана", amount(requireNotNull(d.free))) { open("Расчёт", obj()) }
            d.categories.orEmpty().forEach { r ->
                Line(
                    r.name,
                    amount(r.spent),
                    if (r.over > 0 && !LocalPrivacy.current) "Превышение " + amount(r.over)
                    else "из " + amount(r.limit),
                ) {
                    open("Категория", state.category(r.name))
                }
                if (!LocalPrivacy.current) Progress(r.used.toFloat() / r.limit.coerceAtLeast(1))
            }
        }
        HorizontalDivider()
        Expandable(
            "На текущих счетах",
            R.drawable.wallet,
            d.cash?.let { amount(it) } ?: "Не подтверждено",
        ) {
            d.book.accounts.forEachIndexed { index, account ->
                val balance = d.balances.orEmpty().getOrNull(index)?.balance
                Line(account.name, balance?.let { amount(it) } ?: "Неизвестно") {
                    open("Счёт", state.edit("accounts", account.id))
                }
            }
            Line("Сверить счета") { open("Сверка счетов", obj()) }
        }
        HorizontalDivider()
        Expandable("Накопления", R.drawable.savings, amount(d.capital)) {
            Line("В резерве", amount(d.reserve)) { open("Сверка счетов", obj()) }
            Line("Переведено", amount(d.saved), "Цель " + amount(d.target))
        }
    }
}
