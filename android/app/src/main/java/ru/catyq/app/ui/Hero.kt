package ru.catyq.app

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.*

internal val ApiContract.Dashboard.sceneTime: Int
    get() =
        when (hour) {
            in 6..9 -> 0
            in 10..17 -> 1
            in 18..21 -> 2
            else -> 3
        }

internal fun ApiContract.Dashboard.scene(ink: Boolean, mood: Int) =
    sceneDrawable(ink, mood, LocalDate.parse(serverDate ?: today).monthValue % 12 / 3, sceneTime)

internal fun horizon(time: Int, dark: Boolean) =
    when {
        time == 3 -> Color(0xff18294e)
        dark -> Color(0xff1b365a)
        time == 0 -> Color(0xffffead2)
        time == 2 -> Color(0xffffe3d9)
        else -> Color(0xffcce8ff)
    }

@Composable
internal fun Banner(
    ink: Boolean,
    height: Dp,
    modifier: Modifier = Modifier,
    image: Int? = null,
    sceneTime: Int? = null,
    fullBleed: Boolean = false,
    picture: @Composable (BoxScope.(Modifier) -> Unit)? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val dark = c.surface.luminance() < .5f
    val manga = LocalManga.current
    val home = sceneTime != null
    val shape = if (fullBleed) RectangleShape else panelShape()
    val sky =
        when {
            ink -> if (home) Color(0xff121212) else Color(0xff151515)
            sceneTime == 3 -> Color(0xff18294e)
            manga -> Color(0xffe5f3ff)
            home -> horizon(requireNotNull(sceneTime), dark)
            else -> c.secondaryContainer
        }
    val fg =
        when {
            ink || sceneTime == 3 -> Color(0xfffffdf6)
            manga -> Color(0xff12213a)
            else -> c.onSurface
        }
    val floor =
        when {
            ink || !home || manga -> sky
            sceneTime == 3 -> Color(0xff21355d)
            else -> lerp(sky, c.background, .56f)
        }
    val border =
        when {
            ink && !dark -> Color(0xff131312)
            else -> c.onSurface
        }
    val shadow =
        if (manga) Modifier.printShadow(if (dark) Color.Black else c.onSurface)
        else if (!fullBleed)
            Modifier.shadow(
                5.dp,
                shape,
                clip = false,
                ambientColor = Color(0xff163c65),
                spotColor = Color(0xff163c65),
            )
        else Modifier
    Box(
        modifier
            .fillMaxWidth()
            .heightIn(min = height)
            .then(shadow)
            .clip(shape)
            .background(Brush.verticalGradient(listOf(sky, floor)))
            .then(if (manga || ink) Modifier.border(2.dp, border, shape) else Modifier)
            .drawBehind {
                if (ink) {
                    val step = 4.dp.toPx()
                    val radius = .9.dp.toPx()
                    var x = step / 2
                    while (x < size.width) {
                        var y = step / 2
                        while (y < size.height) {
                            val u = x / size.width
                            val v = y / size.height
                            val edge =
                                if (home)
                                    maxOf(
                                        1 - u * 5 - v,
                                        1 - kotlin.math.abs(u - .48f) * 7 - (1 - v) * .58f,
                                    )
                                else maxOf(v - u * 5, (u - .52f) * 3 - v * .7f)
                            if (edge > 0)
                                drawCircle(
                                    Color.White.copy(alpha = .36f * edge.coerceAtMost(1f)),
                                    radius,
                                    Offset(x, y),
                                )
                            y += step
                        }
                        x += step
                    }
                    if (home) {
                        val origin = Offset(size.width * .41f, size.height * .28f)
                        for (k in 0..15) {
                            val angle = (k * 4.5 - 72) * Math.PI / 180
                            val ray =
                                Offset(
                                    kotlin.math.cos(angle).toFloat(),
                                    kotlin.math.sin(angle).toFloat(),
                                ) * size.width * .16f
                            drawLine(
                                Color.White.copy(alpha = .65f),
                                origin + ray * (.36f + (k % 4) * .06f),
                                origin + ray,
                                .55.dp.toPx(),
                            )
                        }
                    }
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        if (image != null)
            Box(Modifier.matchParentSize()) {
                val fraction = if (home) (if (ink) .53f else .57f) else .45f
                val slope = if (home) .24f else .15f
                val edge = GenericShape { size, _ ->
                    moveTo(size.width * slope, 0f)
                    lineTo(size.width, 0f)
                    lineTo(size.width, size.height)
                    lineTo(0f, size.height)
                    close()
                }
                val panel =
                    Modifier.align(Alignment.CenterEnd).fillMaxHeight().fillMaxWidth(fraction)
                if (ink) Box(panel.offset(x = (-4).dp).clip(edge).background(Color.White))
                Box(
                    if (ink) panel.clip(edge)
                    else
                        panel
                            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
                            .drawWithContent {
                                drawContent()
                                drawRect(
                                    Brush.horizontalGradient(
                                        listOf(Color.Transparent, Color.Black),
                                        endX = size.width * .35f,
                                    ),
                                    blendMode = BlendMode.DstIn,
                                )
                                if (fullBleed)
                                    drawRect(
                                        Brush.verticalGradient(
                                            listOf(Color.Transparent, Color.Black),
                                            endY = size.height * .14f,
                                        ),
                                        blendMode = BlendMode.DstIn,
                                    )
                            }
                ) {
                    val fill =
                        Modifier.fillMaxSize().then(if (dark) Modifier.alpha(.85f) else Modifier)
                    if (picture != null) picture(fill) else Pic(image, null, fill)
                }
            }
        CompositionLocalProvider(LocalContentColor provides fg) { content() }
    }
}

@Composable
internal fun Hero(
    d: ApiContract.Dashboard,
    show: Boolean,
    art: Boolean,
    reaction: Int?,
    status: DayStatus?,
    mascotCaption: String,
    motion: Boolean,
    calc: () -> Unit,
    gallery: () -> Unit,
    fullBleed: Boolean,
    result: Long?,
) {
    val hidden = LocalPrivacy.current
    val scene =
        if (hidden || d.stale) 0
        else if (reaction == null && d.mood == 4 && status != null && status.gap == null) 3
        else (reaction ?: d.mood).takeIf { it in moods.indices } ?: 0
    val image = d.scene(art, scene)
    val current = d.serverDate.orEmpty().take(7)
    val past = d.month < current
    val price =
        (if (past) result else d.dayBudget?.remaining)?.let { amount(it) }
            ?: if (hidden) "••••" else "Неизвестно"
    val label =
        when {
            past -> "Итог месяца"
            d.month != current -> "В день по плану"
            d.dayBudget == null -> "Уточните остатки"
            else -> "Осталось на сегодня"
        }
    val caption =
        when {
            past -> "Доходы за вычетом расходов"
            d.dayBudget != null -> periodLabel(d.salary, d.dayBudget.days, false)
            else -> "Укажите остаток счёта"
        }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val compact = maxWidth < 330.dp
        val visible = show && LocalDensity.current.fontScale <= 1.35f
        val height = (maxWidth * (if (fullBleed) .47f else .44f)).coerceIn(168.dp, 278.dp)
        val maximum = if (maxWidth >= 480.dp) 74f else 52f
        val priceSize =
            if (visible) (maxWidth.value * .46f * 1.63f / price.length).coerceIn(15f, maximum)
            else maximum
        Banner(
            art,
            height,
            image = if (visible) image else null,
            sceneTime = d.sceneTime,
            fullBleed = fullBleed,
            picture = { fill ->
                val animate = motion && android.animation.ValueAnimator.areAnimatorsEnabled()
                val scale =
                    if (animate)
                        rememberInfiniteTransition(label = "Маскот")
                            .animateFloat(
                                1f,
                                1.035f,
                                infiniteRepeatable(tween(2100), RepeatMode.Reverse),
                                label = "Дыхание",
                            )
                    else rememberUpdatedState(1f)
                val fade = remember(image) { Animatable(if (animate && art) .55f else 1f) }
                LaunchedEffect(fade, animate) {
                    if (animate) fade.animateTo(1f, tween(320)) else fade.snapTo(1f)
                }
                Pic(
                    image,
                    if (hidden || d.stale) "Маскот" else mascotCaption,
                    fill.clickable(onClick = gallery).graphicsLayer {
                        alpha = fade.value
                        scaleX = scale.value
                        scaleY = scale.value
                    },
                )
                if (reaction != null && !hidden)
                    Text(
                        if (reaction == 2) "₽   ₽   ₽" else "✦    ✦    ✦",
                        Modifier.align(Alignment.TopEnd)
                            .padding(10.dp)
                            .background(Color.Black)
                            .padding(6.dp),
                        color = Color.White,
                    )
            },
        ) {
            Column(
                Modifier.fillMaxWidth(if (visible) .53f else 1f)
                    .clickable(onClickLabel = "Как посчитано", onClick = calc)
                    .padding(
                        start = if (!visible) 8.dp else if (compact) 11.dp else 18.dp,
                        end = if (visible) 4.dp else 8.dp,
                        top = 16.dp,
                        bottom = 22.dp,
                    ),
                horizontalAlignment =
                    if (visible) Alignment.Start else Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        label,
                        Modifier.weight(1f, false),
                        fontSize = if (compact) 12.sp else 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        letterSpacing = (-.03).em,
                        lineHeight = 17.sp,
                    )
                    if (!compact && this@BoxWithConstraints.maxWidth < 480.dp)
                        Icon(
                            painterResource(R.drawable.info),
                            null,
                            Modifier.padding(start = 5.dp).size(14.dp),
                        )
                }
                Text(
                    buildAnnotatedString {
                        append(price.removeSuffix("₽"))
                        if (price.endsWith("₽"))
                            withStyle(
                                SpanStyle(fontSize = .74.em, fontWeight = FontWeight.SemiBold)
                            ) {
                                append("₽")
                            }
                    },
                    Modifier.padding(bottom = if (art) 10.dp else 3.dp).drawBehind {
                        if (art)
                            drawContext.canvas.withSave {
                                drawContext.canvas.rotate(-2f)
                                brushStroke(
                                    Color(0xffff4031),
                                    -4.dp.toPx(),
                                    size.height + 1.dp.toPx(),
                                    size.width + 6.dp.toPx(),
                                    7.dp.toPx(),
                                )
                            }
                    },
                    fontWeight = FontWeight.ExtraBold,
                    fontStyle = if (art) FontStyle.Italic else FontStyle.Normal,
                    letterSpacing = (-.04).em,
                    autoSize =
                        TextAutoSize.StepBased(minFontSize = 12.sp, maxFontSize = priceSize.sp),
                    maxLines = 1,
                    lineHeight = 1.09.em,
                )
                Text(
                    caption,
                    fontWeight = FontWeight.Medium,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    color = LocalContentColor.current.copy(alpha = .88f),
                )
                if (this@BoxWithConstraints.maxWidth >= 480.dp)
                    Text("Как посчитано  →", fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
            }
        }
    }
}

@Composable
internal fun SectionBanner(d: ApiContract.Dashboard, page: Int, show: Boolean) {
    val ink = LocalManga.current
    val mood =
        when (page) {
            2 -> 7
            3 -> 5
            else -> 3
        }
    val negative = !LocalPrivacy.current && (d.free ?: 0) < 0
    Banner(
        ink,
        when (page) {
            2 -> 116.dp
            3 -> 132.dp
            else -> 96.dp
        },
        image = if (show) d.scene(ink, mood) else null,
    ) {
        Column(
            Modifier.fillMaxWidth(if (show) .54f else 1f)
                .padding(start = 18.dp, end = 6.dp, top = 16.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (page == 4) Heading("Настройки", size = 24)
            else {
                Text(
                    when {
                        page == 3 -> "Всего накоплено"
                        negative -> "По плану не хватает"
                        else -> "Свободно сверх плана"
                    },
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = 19.sp,
                )
                Text(
                    amount(if (page == 3) d.capital else kotlin.math.abs(requireNotNull(d.free))),
                    autoSize = TextAutoSize.StepBased(minFontSize = 12.sp, maxFontSize = 28.sp),
                    lineHeight = 1.15.em,
                    maxLines = 1,
                    fontWeight = FontWeight.ExtraBold,
                    fontStyle = if (ink) FontStyle.Italic else FontStyle.Normal,
                    letterSpacing = (-.035).em,
                )
                Text(
                    if (page == 3) "На накопительных счетах"
                    else "Цель накоплений · " + amount(d.target).replace(' ', '\u00a0'),
                    fontSize = 13.sp,
                    lineHeight = 17.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = LocalContentColor.current.copy(alpha = .85f),
                )
            }
        }
    }
}
