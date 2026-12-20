package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.YearMonth
import java.time.format.TextStyle

private val onest =
    FontFamily(
        (400..900 step 100).map {
            Font(
                R.font.onest,
                FontWeight(it),
                variationSettings = FontVariation.Settings(FontVariation.weight(it)),
            )
        }
    )

internal val appType =
    Typography().let {
        it.copy(
            bodyLarge = it.bodyLarge.copy(fontFamily = onest, letterSpacing = (-.2).sp),
            bodyMedium = it.bodyMedium.copy(fontFamily = onest),
            labelLarge = it.labelLarge.copy(fontFamily = onest),
            titleLarge = it.titleLarge.copy(fontFamily = onest),
        )
    }

internal fun colors(manga: Boolean, dark: Boolean): ColorScheme {
    fun tone(light: Long, night: Long) = Color(if (dark) night else light)
    val fg = if (manga) tone(0xff1a1918, 0xfffbf9f4) else tone(0xff15233d, 0xfff1f5ff)
    val paper = if (manga) tone(0xfffffefa, 0xff252422) else tone(0xffffffff, 0xff1a2334)
    val brand = if (manga) tone(0xffbc3528, 0xffff8974) else tone(0xff305dea, 0xff9ab7ff)
    return (if (dark) darkColorScheme() else lightColorScheme()).copy(
        background = if (manga) tone(0xfff8f7f3, 0xff191817) else tone(0xfff4f6fb, 0xff101622),
        onBackground = fg,
        surface = paper,
        onSurface = fg,
        onSurfaceVariant =
            if (manga) tone(0xff6e6964, 0xffc1bdb7) else tone(0xff586780, 0xffaab8cf),
        surfaceVariant = if (manga) tone(0xffedeae4, 0xff35332f) else tone(0xffe9efff, 0xff293a5a),
        outlineVariant = if (manga) tone(0xffe7e4dc, 0xff403e39) else tone(0xffe3e8f2, 0xff313e54),
        primary = if (manga) fg else brand,
        onPrimary = paper,
        secondary = brand,
        secondaryContainer = tone(0xffdcecff, 0xff202f55),
        errorContainer = tone(0xfffff2e5, 0xff412d27),
        onErrorContainer = tone(0xffa6451c, 0xffffc291),
    )
}

@Composable
internal fun TabBar(page: Int, navigate: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    val icons =
        listOf(
            R.drawable.home,
            R.drawable.transfers,
            R.drawable.calendar,
            R.drawable.target,
            R.drawable.more,
        )
    Column(Modifier.background(c.surface).navigationBarsPadding()) {
        HorizontalDivider()
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val labelSize =
                with(LocalDensity.current) { (maxWidth / 30).toSp().value.coerceAtMost(11f).sp }
            Row {
                titles.forEachIndexed { index, title ->
                    val active = page == index
                    val tint = if (active) c.secondary else c.onSurfaceVariant
                    Column(
                        Modifier.weight(if (index == 1) 1.15f else 1f)
                            .semantics { selected = active }
                            .clickable(role = Role.Tab) { navigate(index) }
                            .drawBehind {
                                if (active)
                                    drawRoundRect(
                                        tint,
                                        Offset(size.width / 2 - 15.dp.toPx(), 0f),
                                        Size(30.dp.toPx(), 3.dp.toPx()),
                                        CornerRadius(2.dp.toPx()),
                                    )
                            }
                            .heightIn(min = 68.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Icon(painterResource(icons[index]), null, Modifier.size(21.dp), tint)
                        Spacer(Modifier.height(5.dp))
                        Text(
                            title,
                            color = tint,
                            fontSize = labelSize,
                            lineHeight = 15.sp,
                            fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun Wordmark() {
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically) {
        Canvas(Modifier.size(24.dp, 30.dp)) {
            val unit = size.width / 26
            val carton =
                Path().apply {
                    moveTo(4 * unit, 2 * unit)
                    lineTo(20 * unit, 2 * unit)
                    lineTo(20 * unit, 8 * unit)
                    lineTo(25 * unit, 15 * unit)
                    lineTo(25 * unit, 30 * unit)
                    lineTo(unit, 30 * unit)
                    lineTo(unit, 15 * unit)
                    lineTo(4 * unit, 8 * unit)
                    close()
                }
            drawPath(carton, c.secondary)
            fun seam(x: Int, y: Int, tx: Int, ty: Int) =
                drawLine(
                    c.surface,
                    Offset(x * unit, y * unit),
                    Offset(tx * unit, ty * unit),
                    1.6f * unit,
                )
            seam(5, 8, 19, 8)
            seam(19, 8, 15, 15)
            seam(2, 15, 15, 15)
            seam(15, 15, 15, 29)
            seam(6, 21, 8, 23)
            seam(8, 23, 10, 21)
        }
        Text(
            "Catyq",
            Modifier.padding(start = 6.dp),
            fontStyle = FontStyle.Italic,
            fontWeight = FontWeight.Black,
            fontSize = 28.sp,
            letterSpacing = (-1.8).sp,
        )
    }
}

@Composable
internal fun DashboardHeader(
    page: Int,
    d: ApiContract.Dashboard,
    vm: Model,
    open: Open,
    pick: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val month = YearMonth.parse(d.month)
    var menu by remember { mutableStateOf(false) }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val compact = maxWidth < 328.dp || LocalDensity.current.fontScale > 1.1f
        Row(
            Modifier.fillMaxWidth().heightIn(min = 74.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (page == 0) {
                if (!compact) Wordmark()
                Box(Modifier.weight(1f)) {
                    Row(
                        Modifier.padding(start = if (compact) 0.dp else 12.dp)
                            .clickable { menu = true }
                            .heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val label = month.month.getDisplayName(TextStyle.FULL_STANDALONE, ru)
                        Text(
                            label.replaceFirstChar { it.uppercase() } +
                                if (d.month == d.serverDate?.take(7)) "" else " " + month.year,
                            Modifier.weight(1f, fill = false),
                            fontSize = 13.sp,
                            lineHeight = 17.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Icon(painterResource(R.drawable.down), null, Modifier.size(16.dp))
                    }
                    DropdownMenu(menu, { menu = false }, containerColor = c.surface) {
                        listOf(
                                "‹ Предыдущий месяц" to month.minusMonths(1).toString(),
                                "Текущий месяц" to "",
                                "Следующий месяц ›" to month.plusMonths(1).toString(),
                            )
                            .forEach { (text, value) ->
                                DropdownMenuItem(
                                    { Text(text) },
                                    {
                                        menu = false
                                        vm.selectMonth(value)
                                    },
                                )
                            }
                        DropdownMenuItem(
                            { Text("Загрузить выписку") },
                            {
                                menu = false
                                pick()
                            },
                        )
                    }
                }
            } else Heading(titles[page], Modifier.weight(1f), size = 23)
            IconButton({ vm.setting("private", !hidden) }) {
                Icon(
                    painterResource(if (hidden) R.drawable.hidden else R.drawable.eye),
                    "Приватность",
                    Modifier.size(21.dp),
                )
            }
            if (page == 0)
                IconButton({ open("Уведомления", obj()) }) {
                    Icon(
                        painterResource(R.drawable.bell),
                        "Уведомления",
                        Modifier.size(21.dp).drawWithContent {
                            drawContent()
                            if (
                                !hidden &&
                                    (!d.alerts.isNullOrEmpty() || d.upcoming.any { it.days <= 3 })
                            ) {
                                val dot = Offset(size.width - 3.dp.toPx(), 2.dp.toPx())
                                drawCircle(c.background, 5.dp.toPx(), dot)
                                drawCircle(c.secondary, 3.dp.toPx(), dot)
                            }
                        },
                    )
                }
            IconButton(
                onClick = { open("Операция", obj()) },
                shape = RoundedCornerShape(if (manga) 7.dp else 14.dp),
                colors =
                    IconButtonDefaults.filledIconButtonColors(
                        containerColor = if (manga) c.primary else Color(0xff325ff1),
                        contentColor = if (manga) c.surface else Color.White,
                    ),
            ) {
                Text(
                    "+",
                    fontSize = 26.sp,
                    modifier = Modifier.semantics { contentDescription = "Новая операция" },
                )
            }
        }
    }
}
