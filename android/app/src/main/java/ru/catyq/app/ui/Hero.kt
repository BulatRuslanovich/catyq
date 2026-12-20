package ru.catyq.app

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.unit.*
import java.time.*

@Composable
internal fun Hero(
    d: ApiContract.Dashboard,
    index: Int,
    show: Boolean,
    art: Boolean,
    reaction: Int?,
    status: DayStatus?,
    motion: Boolean,
    calc: () -> Unit,
    gallery: () -> Unit,
) {
    val isHome = index == 0
    val free = requireNotNull(d.free)

    val price =
        amount(
            when (index) {
                1 -> requireNotNull(d.gross)
                2 -> free
                3 -> d.capital
                else -> d.dayBudget?.remaining ?: 0L
            }
        )
    val date = LocalDate.parse(d.today)
    val scene =
        if (LocalPrivacy.current || d.stale) 0
        else if (reaction == null && d.mood == 4 && status != null && status.gap == null) 3
        else (reaction ?: d.mood).takeIf { it in moods.indices } ?: 0
    val caption =
        if (reaction == null && scene != 6 && status != null) status.label else moods[scene]
    val h = d.hour
    val time =
        when (h) {
            in 6..9 -> 0
            in 10..17 -> 1
            in 18..21 -> 2
            else -> 3
        }
    val image =
        when (index) {
            1 -> R.drawable.m2
            2 -> R.drawable.m7
            3 -> R.drawable.m5
            4 -> R.drawable.m3
            else -> sceneDrawable(art, scene, date.monthValue % 12 / 3, time)
        }
    val c = MaterialTheme.colorScheme
    val manga = LocalManga.current
    val visible =
        show && (isHome || manga) && LocalDensity.current.fontScale <= 1.15f && price.length <= 11
    val shape = if (isHome) RectangleShape else panelShape()
    val sky = if (manga) c.surface else c.secondaryContainer
    Box(
        Modifier.fillMaxWidth()
            .heightIn(min = if (isHome) 160.dp else 110.dp)
            .clip(shape)
            .background(Brush.horizontalGradient(listOf(lerp(sky, c.surface, .45f), sky, sky)))
            .drawBehind {
                if (manga) {
                    val step = 4.dp.toPx()
                    for (i in 0..28) for (j in 0..16) {
                        val alpha = .22f * (1f - i / 28f - j / 16f).coerceAtLeast(0f)
                        if (alpha == 0f) break
                        drawCircle(
                            c.onSurface.copy(alpha = alpha),
                            .85.dp.toPx(),
                            Offset(step * i, size.height - step * j),
                        )
                    }
                }
            },
        contentAlignment = Alignment.CenterStart,
    ) {
        if (visible)
            Box(Modifier.matchParentSize()) {
                val animate =
                    isHome && motion && android.animation.ValueAnimator.areAnimatorsEnabled()
                val scale =
                    if (animate) {
                        rememberInfiniteTransition(label = "Маскот")
                            .animateFloat(
                                1f,
                                1.035f,
                                infiniteRepeatable(tween(2100), RepeatMode.Reverse),
                                label = "Дыхание",
                            )
                    } else rememberUpdatedState(1f)
                val fade =
                    if (animate && art) {
                        val opacity = remember(image) { Animatable(.55f) }
                        LaunchedEffect(opacity) { opacity.animateTo(1f, tween(320)) }
                        opacity.asState()
                    } else rememberUpdatedState(1f)
                val ink = art || !isHome
                val edge = GenericShape { size, _ ->
                    moveTo(size.width * .23f, 0f)
                    lineTo(size.width, 0f)
                    lineTo(size.width, size.height)
                    lineTo(0f, size.height)
                    close()
                }
                val panel =
                    Modifier.align(Alignment.CenterEnd)
                        .fillMaxHeight()
                        .fillMaxWidth(if (isHome) .44f else .38f)
                Box(
                    if (ink)
                        panel.clip(edge).drawWithContent {
                            drawContent()
                            drawLine(
                                c.onSurface,
                                Offset(size.width * .23f, 0f),
                                Offset(0f, size.height),
                                4.dp.toPx(),
                            )
                        }
                    else
                        panel.clipToBounds().drawWithContent {
                            drawContent()
                            drawRect(
                                Brush.horizontalGradient(
                                    listOf(sky, sky.copy(alpha = 0f)),
                                    endX = size.width * .26f,
                                )
                            )
                        }
                ) {
                    Pic(
                        image,
                        if (isHome && !LocalPrivacy.current && !d.stale) caption else "Маскот",
                        Modifier.fillMaxSize()
                            .clickable { gallery() }
                            .graphicsLayer {
                                alpha = fade.value
                                scaleX = scale.value
                                scaleY = scale.value
                            },
                    )
                }
                if (isHome && reaction != null && !LocalPrivacy.current) {
                    Text(
                        if (reaction == 2) "₽   ₽   ₽" else "✦    ✦    ✦",
                        Modifier.align(Alignment.TopEnd)
                            .padding(10.dp)
                            .background(Color.Black)
                            .padding(6.dp),
                        color = Color.White,
                    )
                }
            }
        Column(
            Modifier.fillMaxWidth(if (visible) .56f else 1f)
                .clickable(onClickLabel = "Как посчитано", onClick = calc)
                .padding(
                    start = if (visible) 18.dp else 8.dp,
                    end = 8.dp,
                    top = 14.dp,
                    bottom = 14.dp,
                ),
            horizontalAlignment = if (visible) Alignment.Start else Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val label =
                when (index) {
                    1 -> "Расходы"
                    2 -> "Сверх плана"
                    3 -> "Всего накоплено"
                    else ->
                        if (d.month != d.serverDate.orEmpty().take(7)) "План · " + d.month
                        else "Осталось на сегодня"
                }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(label, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 18.sp)
                if (isHome)
                    Icon(
                        painterResource(R.drawable.info),
                        null,
                        Modifier.padding(start = 5.dp).size(15.dp),
                    )
            }
            val value = if (isHome && d.dayBudget == null) "Нет данных" else price
            val maxSize = if (isHome) 46 else 36
            Text(
                value,
                Modifier.drawBehind {
                    if (manga)
                        drawLine(
                            c.secondary,
                            Offset(0f, size.height),
                            Offset(size.width, size.height - 3.dp.toPx()),
                            3.dp.toPx(),
                        )
                },
                fontWeight = if (manga) FontWeight.Black else FontWeight.ExtraBold,
                fontStyle = if (manga) FontStyle.Italic else FontStyle.Normal,
                letterSpacing = (-.055).em,
                autoSize = TextAutoSize.StepBased(minFontSize = 14.sp, maxFontSize = maxSize.sp),
                lineHeight = 1.15.em,
                maxLines = 1,
            )
            if (isHome)
                Caption(
                    d.dayBudget?.let { periodLabel(d.salary, it.days, false) } ?: "Сверьте счета"
                )
        }
    }
}
