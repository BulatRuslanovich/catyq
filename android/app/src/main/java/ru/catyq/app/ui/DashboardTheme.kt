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

internal val oswald = FontFamily(Font(R.font.oswald_bold, FontWeight.Bold))
internal val nunito = FontFamily(Font(R.font.nunito_black, FontWeight.Black))

internal val appType =
    Typography().let {
        it.copy(
            bodyLarge =
                it.bodyLarge.copy(
                    fontFamily = onest,
                    fontSize = 15.sp,
                    lineHeight = 21.sp,
                    letterSpacing = (-.25).sp,
                ),
            bodyMedium = it.bodyMedium.copy(fontFamily = onest, letterSpacing = (-.25).sp),
            bodySmall = it.bodySmall.copy(fontFamily = onest),
            labelLarge = it.labelLarge.copy(fontFamily = onest, letterSpacing = (-.25).sp),
            labelMedium = it.labelMedium.copy(fontFamily = onest),
            titleLarge = it.titleLarge.copy(fontFamily = onest),
        )
    }

internal fun colors(manga: Boolean, dark: Boolean): ColorScheme {
    fun tone(light: Long, night: Long) = Color(if (dark) night else light)
    val fg = if (manga) tone(0xff171716, 0xfffffdf6) else tone(0xff142b46, 0xfff1f7ff)
    val paper = if (manga) tone(0xfffffefa, 0xff232321) else tone(0xffffffff, 0xff16263b)
    val brand = if (manga) tone(0xffbc271c, 0xffff8878) else tone(0xff145dba, 0xff92caff)
    val soft = if (manga) tone(0xffeeece5, 0xff33332e) else tone(0xffeaf3fb, 0xff203651)
    val dim = if (manga) tone(0xff676460, 0xffc7c4be) else tone(0xff516880, 0xffaec2da)
    val alert = if (manga) tone(0xffb52719, 0xffffab97) else tone(0xffab401d, 0xffffb791)
    return (if (dark) darkColorScheme() else lightColorScheme()).copy(
        background = if (manga) tone(0xfffaf9f5, 0xff181817) else tone(0xfffcfdff, 0xff0e1929),
        onBackground = fg,
        surface = paper,
        surfaceContainer = soft,
        surfaceContainerHigh = paper,
        surfaceContainerHighest = soft,
        onSurface = fg,
        onSurfaceVariant = dim,
        surfaceVariant = soft,
        outline = dim,
        outlineVariant = if (manga) tone(0xffdbd9d2, 0xff454540) else tone(0xffdce6ed, 0xff2d4159),
        primary = if (manga) fg else brand,
        onPrimary = paper,
        secondary = brand,
        tertiary = if (manga) fg else tone(0xff047464, 0xff82dbc2),
        onSecondary = paper,
        secondaryContainer = tone(0xffe3f2ff, 0xff1b365a),
        onSecondaryContainer = fg,
        error = alert,
        errorContainer = if (manga) tone(0xffffeae1, 0xff492824) else tone(0xfffff2e5, 0xff3c2925),
        onErrorContainer = alert,
    )
}

@Composable
internal fun controlShape() = RoundedCornerShape(if (LocalManga.current) 4.dp else 14.dp)

@Composable internal fun panelShape() = RoundedCornerShape(if (LocalManga.current) 3.dp else 24.dp)

internal fun Modifier.printShadow(color: Color, offset: Int = 3) = drawBehind {
    drawRoundRect(
        color,
        Offset(offset.dp.toPx(), (offset + 1).dp.toPx()),
        size,
        CornerRadius(3.dp.toPx()),
    )
}

internal fun Modifier.actionShadow(c: ColorScheme, manga: Boolean) =
    if (manga)
        drawBehind {
            drawRoundRect(
                c.onSurface,
                Offset(3.dp.toPx(), 3.dp.toPx()),
                size,
                CornerRadius(4.dp.toPx()),
            )
            drawRoundRect(
                c.surface,
                Offset(2.dp.toPx(), 2.dp.toPx()),
                size,
                CornerRadius(4.dp.toPx()),
            )
        }
    else this

internal fun androidx.compose.ui.graphics.drawscope.DrawScope.brushStroke(
    color: Color,
    x: Float,
    y: Float,
    width: Float,
    height: Float,
) {
    val ink =
        Path().apply {
            moveTo(x, y + height * .35f)
            lineTo(x + width * .16f, y + height * .17f)
            lineTo(x + width * .12f, y + height * .34f)
            lineTo(x + width * .85f, y)
            lineTo(x + width, y + height * .09f)
            lineTo(x + width * .96f, y + height * .53f)
            lineTo(x + width, y + height * .62f)
            lineTo(x + width * .42f, y + height * .78f)
            lineTo(x + width * .52f, y + height * .85f)
            lineTo(x + width * .01f, y + height)
            lineTo(x + width * .04f, y + height * .72f)
            close()
        }
    drawPath(ink, color)
}

@Composable
internal fun TabBar(page: Int, navigate: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val icons =
        listOf(
            R.drawable.home,
            R.drawable.transfers,
            R.drawable.tab_plan,
            R.drawable.target,
            R.drawable.more,
        )
    Column(Modifier.background(c.surface).navigationBarsPadding()) {
        HorizontalDivider(
            thickness = if (manga) 2.dp else 1.dp,
            color = if (manga) c.onSurface else c.outlineVariant,
        )
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val labelSize =
                with(LocalDensity.current) { (maxWidth / 30).toSp().value.coerceAtMost(11f).sp }
            Row(Modifier.padding(horizontal = 7.dp)) {
                titles.forEachIndexed { index, title ->
                    val active = page == index
                    val tint = if (active) c.secondary else c.onSurfaceVariant
                    Column(
                        Modifier.weight(if (index == 1) 1.15f else 1f)
                            .semantics { selected = active }
                            .clickable(role = Role.Tab) { navigate(index) }
                            .drawBehind {
                                if (active && manga)
                                    brushStroke(
                                        tint,
                                        size.width / 2 - 16.dp.toPx(),
                                        -2.dp.toPx(),
                                        32.dp.toPx(),
                                        5.dp.toPx(),
                                    )
                                else if (active)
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
                        Icon(
                            painterResource(icons[index]),
                            null,
                            Modifier.size(24.dp).drawWithContent {
                                drawContext.canvas.withSave {
                                    if (manga) {
                                        drawContext.canvas.translate(1.dp.toPx(), 0f)
                                        drawContext.canvas.skew(-.10f, 0f)
                                    }
                                    drawContent()
                                }
                            },
                            tint,
                        )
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
internal fun Wordmark(size: Int = 29, icon: Boolean = true) {
    val manga = LocalManga.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon)
            Image(
                painterResource(if (manga) R.drawable.logo_manga else R.drawable.logo_classic),
                null,
                Modifier.size((size * .83f).dp),
            )
        Text(
            "Catyq",
            fontFamily = if (manga) onest else nunito,
            fontStyle = FontStyle.Italic,
            fontWeight = FontWeight.Black,
            fontSize = size.sp,
            lineHeight = (size + 6).sp,
            letterSpacing = (-.075).em,
        )
    }
}

@Composable
internal fun DashboardHeader(
    page: Int,
    d: ApiContract.Dashboard,
    vm: Model,
    open: Open,
    art: Boolean = LocalManga.current,
    pick: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val month = YearMonth.parse(d.month)
    var menu by remember { mutableStateOf(false) }
    val settings by vm.settings.collectAsState()
    val landscape =
        page == 0 &&
            !manga &&
            !art &&
            !d.stale &&
            settings[androidx.datastore.preferences.core.booleanPreferencesKey("hide")] != true
    val sky = if (landscape) horizon(d.sceneTime, c.surface.luminance() < .5f) else c.background
    val night = landscape && d.sceneTime == 3
    CompositionLocalProvider(LocalContentColor provides if (night) Color.White else c.onSurface) {
        BoxWithConstraints(
            Modifier.fillMaxWidth()
                .background(Brush.verticalGradient(listOf(if (night) sky else c.background, sky)))
                .padding(horizontal = gutter())
        ) {
            val compact = maxWidth < 346.dp || LocalDensity.current.fontScale > 1.1f
            val tiny = maxWidth < 318.dp || LocalDensity.current.fontScale > 1.2f
            Row(
                Modifier.fillMaxWidth().heightIn(min = 70.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (LocalDensity.current.fontScale < 1.35f)
                    Wordmark(if (tiny) 21 else if (compact) 24 else 29, !tiny)
                Box(Modifier.weight(1f)) {
                    Row(
                        Modifier.padding(start = if (compact) 6.dp else 12.dp)
                            .clickable { menu = true }
                            .heightIn(min = 48.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        val label = month.month.getDisplayName(TextStyle.FULL_STANDALONE, ru)
                        Text(
                            when {
                                d.month == d.serverDate?.take(7) ->
                                    label.replaceFirstChar { it.uppercase() }
                                this@BoxWithConstraints.maxWidth < 374.dp ->
                                    d.month.takeLast(2) + "." + month.year
                                else -> label.replaceFirstChar { it.uppercase() } + " " + month.year
                            },
                            Modifier.weight(1f, fill = false),
                            fontSize = if (compact) 12.sp else 13.sp,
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
                                        (!d.alerts.isNullOrEmpty() ||
                                            d.upcoming.any { it.days <= 3 })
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
                    modifier =
                        Modifier.padding(start = if (compact) 0.dp else 4.dp)
                            .size(44.dp)
                            .actionShadow(c, manga),
                    shape =
                        if (manga) controlShape()
                        else androidx.compose.foundation.shape.CircleShape,
                    colors =
                        IconButtonDefaults.filledIconButtonColors(
                            containerColor =
                                if (!manga && c.surface.luminance() < .5f) Color(0xff325ff1)
                                else c.primary,
                            contentColor = if (manga) c.surface else Color.White,
                        ),
                ) {
                    Text(
                        "+",
                        fontSize = 24.sp,
                        lineHeight = 26.sp,
                        modifier = Modifier.semantics { contentDescription = "Новая операция" },
                    )
                }
            }
        }
    }
}
