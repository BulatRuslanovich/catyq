package ru.catyq.app

import android.content.Intent
import android.hardware.biometrics.BiometricManager.Authenticators.*
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.*
import android.view.WindowManager
import androidx.activity.*
import androidx.activity.compose.*
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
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
import androidx.compose.ui.text.input.*
import androidx.compose.ui.unit.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.lifecycle.lifecycleScope
import androidx.navigation.compose.*
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import org.json.*

class MainActivity : ComponentActivity() {
    private val vm by viewModels<Model>()
    private var unlocked by mutableStateOf(false)
    private var asking = false

    private var pdfMonth: String? = null
    private val pdfDestination = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/pdf")
    ) { uri ->
        val month = pdfMonth
        pdfMonth = null
        if (uri != null && month != null) lifecycleScope.launch {
            snapshotFlow { unlocked }.first { it }
            vm.busy.first { !it }
            if (vm.state.value?.dashboard != null) vm.export(uri, "pdf", month)
        }
    }

    fun saveReport(month: String) {
        pdfMonth = month
        pdfDestination.launch("catyq-$month.pdf")
    }

    override fun onSaveInstanceState(outState: Bundle) {
        outState.putString("pdfMonth", pdfMonth)
        super.onSaveInstanceState(outState)
    }

    private fun receive(i: Intent) {
        vm.autoFile = i.action == Intent.ACTION_SEND
        if (vm.autoFile)
            vm.file.value =
                i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)?.takeIf {
                    it.scheme == "content"
                }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pdfMonth = savedInstanceState?.getString("pdfMonth")
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (savedInstanceState == null) receive(intent)
        setContent {
            if (unlocked) Catyq(vm)
            else
                Button(onClick = { unlock() }, modifier = Modifier.systemBarsPadding()) {
                    Text("Разблокировать")
                }
        }
    }

    override fun onStop() {
        super.onStop()
        unlocked = false
    }

    override fun onStart() {
        super.onStart()
        unlock()
    }

    private fun unlock() {
        if (asking) return
        lifecycleScope.launch {
            val lock = appSettings()
            if (!lock) {
                vm.resume(foreground = true)
                unlocked = true
                return@launch
            }
            asking = true
            BiometricPrompt.Builder(this@MainActivity)
                .setTitle("Открыть Catyq")
                .setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
                .build()
                .authenticate(
                    CancellationSignal(),
                    mainExecutor,
                    object : BiometricPrompt.AuthenticationCallback() {
                        override fun onAuthenticationSucceeded(
                            result: BiometricPrompt.AuthenticationResult
                        ) {
                            asking = false
                            vm.resume(foreground = true)
                            unlocked = true
                        }

                        override fun onAuthenticationError(code: Int, message: CharSequence) {
                            asking = false
                        }
                    },
                )
        }
    }

    private suspend fun appSettings() =
        vm.app.settings.data.first()[booleanPreferencesKey("lock")] == true
}

val ru = Locale.forLanguageTag("ru")

fun money(n: Long): String =
    java.text.NumberFormat.getNumberInstance(ru)
        .apply {
            minimumFractionDigits = if (n % 100L == 0L) 0 else 2
            maximumFractionDigits = 2
        }
        .format(n.toBigDecimal().movePointLeft(2)) + " ₽"

fun parse(s: String) =
    s.replace(" ", "").replace(',', '.').toBigDecimal().movePointRight(2).longValueExact()

fun JSONObject.text(k: String) = if (isNull(k)) "" else optString(k)

fun dateLabel(s: String) =
    if (s.isEmpty()) "Без даты"
    else LocalDate.parse(s).format(DateTimeFormatter.ofPattern("d MMMM", ru))

val titles = listOf("Сегодня", "Операции", "План", "Цели", "Ещё")
val moods =
    listOf(
        "Всё по плану",
        "Экономия за неделю",
        "Доход поступил",
        "Близко к лимиту",
        "Перерасход",
        "Цель достигнута",
        "Сладких снов",
    )
val LocalManga = staticCompositionLocalOf { true }
val LocalPrivacy = staticCompositionLocalOf { false }

@Composable fun amount(n: Long) = if (LocalPrivacy.current) "••••" else money(n)

@Composable
fun Heading(s: String, modifier: Modifier = Modifier, size: Int = 18) {
    Text(
        s,
        modifier,
        fontSize = size.sp,
        lineHeight = (size + 5).sp,
        fontWeight = if (LocalManga.current) FontWeight.ExtraBold else FontWeight.Bold,
        letterSpacing = (-.035f * size).sp,
        fontStyle = if (LocalManga.current || s == "Catyq") FontStyle.Italic else FontStyle.Normal,
    )
}

@Composable
fun Caption(s: String) {
    Text(
        s,
        fontSize = 13.sp,
        lineHeight = 17.sp,
        color = LocalContentColor.current.copy(alpha = .74f),
    )
}

@Composable
fun Section(s: String) {
    Heading(s, Modifier.padding(top = 18.dp, bottom = 8.dp), 19)
}

@Composable
fun Line(s: String, v: String = "", sub: String = "", click: (() -> Unit)? = null) {
    Row(
        Modifier.fillMaxWidth()
            .heightIn(min = 48.dp)
            .then(if (click != null) Modifier.clickable { click() } else Modifier)
            .padding(vertical = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(s, fontWeight = FontWeight.SemiBold, fontSize = 15.sp)
            if (sub.isNotEmpty()) Caption(sub)
        }
        Text(v, Modifier.widthIn(max = 150.dp), fontWeight = FontWeight.Bold)
        if (click != null) Text("  ›", fontSize = 22.sp)
    }
    HorizontalDivider()
}

@Composable
fun Field(
    s: String,
    v: String,
    decimal: Boolean = false,
    secret: Boolean = false,
    set: (String) -> Unit,
) {
    OutlinedTextField(
        v,
        set,
        label = { Text(s) },
        singleLine = true,
        modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp),
        keyboardOptions =
            KeyboardOptions(
                keyboardType =
                    if (decimal) KeyboardType.Decimal
                    else if (secret) KeyboardType.Password else KeyboardType.Text
            ),
        visualTransformation =
            if (secret) PasswordVisualTransformation() else VisualTransformation.None,
    )
}

@Composable
fun Action(label: String, fn: () -> Unit) {
    Button(
        fn,
        Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(vertical = 3.dp),
        shape = RoundedCornerShape(if (LocalManga.current) 8.dp else 15.dp),
    ) {
        Text(
            label,
            fontWeight = FontWeight.Bold,
            fontStyle = if (LocalManga.current) FontStyle.Italic else FontStyle.Normal,
        )
    }
}

@Composable
fun Choices(options: List<String>, chosen: String, set: (String) -> Unit) {
    Row(
        Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        options.forEach {
            FilterChip(
                chosen == it,
                { set(it) },
                { Text(it) },
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
}

@Composable
internal fun Hero(
    d: ApiContract.Dashboard,
    index: Int,
    show: Boolean,
    art: Boolean,
    reaction: Int?,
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
        else (reaction ?: d.mood).takeIf { it in moods.indices } ?: 0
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
                val animate = isHome && motion && android.animation.ValueAnimator.areAnimatorsEnabled()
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
                        if (isHome && !LocalPrivacy.current) moods[scene] else "Маскот",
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Catyq(vm: Model) {
    val settings by vm.settings.collectAsState()
    fun flag(s: String) = settings[booleanPreferencesKey(s)] == true
    val dark = flag("dark")
    val manga = !flag("classic")
    val private = flag("private")
    val palette = colors(manga, dark)
    val data by vm.state.collectAsState()
    val busy by vm.busy.collectAsState()
    val error by vm.error.collectAsState()
    val offline by vm.offline.collectAsState()
    val ready by vm.ready.collectAsState()
    val uri by vm.file.collectAsState()
    val previewBatch by vm.batch.collectAsState()
    val current = data
    val d = current?.raw
    CompositionLocalProvider(LocalManga provides manga, LocalPrivacy provides private) {
        MaterialTheme(colorScheme = palette, typography = appType) {
            Surface(Modifier.fillMaxSize()) {
                if (!ready) {
                    Box(contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                } else if (d == null || d.optBoolean("setup")) {
                    Column(
                        Modifier.systemBarsPadding()
                            .imePadding()
                            .verticalScroll(rememberScrollState())
                            .padding(20.dp)
                    ) {
                        Heading("Catyq", size = 38)
                        if (d == null) {
                            var url by remember { mutableStateOf(vm.url) }
                            var pw by remember { mutableStateOf("") }
                            Field("Адрес сервера", url) { url = it }
                            Field("Пароль", pw, secret = true) { pw = it }
                            Action("Войти") { vm.login(url, pw) }
                            if (vm.url.isNotBlank()) Action("Повторить подключение") { vm.resume() }
                        } else {
                            var quick by remember { mutableStateOf(true) }
                            Heading(if (quick) "Сколько денег сейчас?" else "Первый месяц")
                            var quickSavings by remember { mutableStateOf("") }
                            var t by remember { mutableStateOf("") }
                            var s by remember { mutableStateOf("") }
                            var capital by remember { mutableStateOf("") }
                            var cash by remember { mutableStateOf("") }
                            var reserve by remember { mutableStateOf("") }
                            var partial by remember { mutableStateOf(false) }
                            val plan = d.getJSONObject("plan")
                            val form = remember { mutableStateMapOf<String, String>() }
                            val start = if (quick) d.text("today") else form["start"] ?: d.text("today")
                            val zone = if (quick) "Europe/Moscow" else form["zone"] ?: "Europe/Moscow"
                            if (quick) {
                                Caption("Введите полные остатки на сегодня, ${dateLabel(d.text("today"))} по Москве. Если зарплата уже в них, ещё раз её добавлять не нужно.")
                                Field("Основная карта ₽", t, true) { t = it }
                                Field("Накопительный счёт ₽", quickSavings, true) { quickSavings = it }
                                Field("Оставить в резерве ₽", reserve, true) { reserve = it }
                                Caption("На накопительном 80 000 ₽, из них отложено 50 000 ₽? Введите 80 000 на счёте и 50 000 в резерве. Позже можно разделить резерв на подушку, покупки и другие цели.")
                            } else {
                                Caption(
                                    "Введите фактические остатки. Оставьте неизвестные суммы пустыми."
                                )
                                Line("Только основная карта", if (partial) "Да" else "Нет") {
                                    partial = !partial
                                }
                                Field("Основная карта ₽", t, true) { t = it }
                                if (!partial) Field("Вторая карта ₽", s, true) { s = it }
                                Field("Накопительный счёт ₽", capital, true) { capital = it }
                                Field("Наличные ₽", cash, true) { cash = it }
                                Field("Оставить в резерве ₽", reserve, true) { reserve = it }
                                Caption("Эту сумму Catyq исключит из бюджета на повседневные расходы.")
                                Field("Дата сверки ГГГГ-ММ-ДД", start) { form["start"] = it }
                                Field("Часовой пояс", zone) { form["zone"] = it }
                                var edit by remember { mutableStateOf(true) }
                                Line("Шаблон месяца", if (edit) "Свернуть" else "Изменить") {
                                    edit = !edit
                                }
                                @Composable
                                fun input(k: String, title: String, cents: Long) {
                                    if (edit)
                                        Field(
                                            title + " ₽",
                                            form[k]
                                                ?: cents
                                                    .toBigDecimal()
                                                    .movePointLeft(2)
                                                    .toPlainString(),
                                            true,
                                        ) {
                                            form[k] = it
                                        }
                                    else
                                        Line(
                                            title,
                                            amount(
                                                form[k]?.let { runCatching { parse(it) }.getOrNull() }
                                                    ?: cents
                                            ),
                                        )
                                }
                                plan.list("items").forEach { i ->
                                    val k = i.text("id")
                                    input(k, i.text("name"), i.optLong("amount"))
                                    if (edit)
                                        Field("Дата ГГГГ-ММ-ДД", form["date" + k] ?: i.text("date")) {
                                            form["date" + k] = it
                                        }
                                    if (edit)
                                        Line(
                                            if (i.text("kind") == "income") "Уже входит в остаток"
                                            else "Уже оплачено до начала учёта",
                                            if (form["done" + k] == "yes") "Да" else "Нет",
                                        ) {
                                            form["done" + k] =
                                                if (form["done" + k] == "yes") "no" else "yes"
                                        }
                                }
                                Caption("Остатки лимитов до конца месяца")
                                val limits = plan.getJSONObject("limits")
                                limits.keys().forEach { k -> input(k, k, limits.getLong(k)) }
                                if (edit && !start.endsWith("-01")) {
                                    Caption(
                                        "Лимиты на полный месяц. Пустое поле повторяет сумму первого месяца."
                                    )
                                    limits.keys().forEach { k ->
                                        Field(k + " на месяц ₽", form["full." + k].orEmpty(), true) {
                                            form["full." + k] = it
                                        }
                                    }
                                }
                                input("target", "Накопления", plan.optLong("target"))
                            }
                            fun setup(): JSONObject {
                                LocalDate.parse(start)
                                val limits = plan.getJSONObject("limits")
                                val schedule = JSONObject(plan.toString())
                                if (quick) {
                                    val balance = parse(t)
                                    val card = obj(
                                        "id" to "t", "name" to "Основная карта", "kind" to "card",
                                        "date" to start, "opening" to balance, "checked" to start,
                                        "bank_balance" to balance,
                                    )
                                    val accounts = JSONArray().put(card)
                                    val locked = parse(reserve.ifBlank { "0" })
                                    if (quickSavings.isNotBlank()) {
                                        val saving = parse(quickSavings)
                                        accounts.put(obj(
                                            "id" to "save", "name" to "Накопительный счёт", "kind" to "saving",
                                            "date" to start, "opening" to saving, "checked" to start,
                                            "bank_balance" to saving,
                                        ))
                                    }
                                    return obj(
                                        "start" to start, "zone" to zone,
                                        "accounts" to accounts,
                                        "reserve" to locked,
                                        "reserve_account" to if (locked > 0 && quickSavings.isNotBlank()) "save" else "",
                                        "partial" to false, "schedules" to schedule,
                                        "first_plan" to JSONObject(schedule.toString()).put("limits_since", start),
                                    )
                                }
                                schedule.list("items").forEach { i ->
                                    val k = i.text("id")
                                    form[k]?.let { i.put("amount", parse(it.ifBlank { "0" })) }
                                    form["date" + k]?.let {
                                        i.put(
                                            "date",
                                            if (it.isBlank()) JSONObject.NULL
                                            else LocalDate.parse(it).toString(),
                                        )
                                    }
                                }
                                form["target"]?.let {
                                    schedule.put("target", parse(it.ifBlank { "0" }))
                                }
                                limits.keys().forEach { k ->
                                    form[k]?.let {
                                        schedule
                                            .getJSONObject("limits")
                                            .put(k, parse(it.ifBlank { "0" }))
                                    }
                                }
                                fun account(id: String, name: String, v: String) =
                                    obj(
                                        "id" to id,
                                        "name" to name,
                                        "date" to start,
                                        "checked" to start.takeIf { v.isNotBlank() },
                                        "bank_balance" to
                                            v.takeIf { it.isNotBlank() }?.let(::parse),
                                        "opening" to v.takeIf { it.isNotBlank() }?.let(::parse),
                                        "kind" to
                                            when (id) {
                                                "save" -> "saving"
                                                "cash" -> "cash"
                                                else -> "card"
                                            },
                                    )
                                val a =
                                    JSONArray()
                                        .put(account("t", "Основная карта", t))
                                        .put(account("save", "Накопительный счёт", capital))
                                if (!partial) a.put(account("s", "Вторая карта", s))
                                a.put(account("cash", "Наличные", cash))
                                val initial =
                                    JSONObject(schedule.toString()).put("limits_since", start)
                                limits.keys().forEach { k ->
                                    form["full." + k]
                                        ?.takeIf { it.isNotBlank() }
                                        ?.let { schedule.getJSONObject("limits").put(k, parse(it)) }
                                }
                                initial.list("items").forEach { i ->
                                    if (form["done" + i.text("id")] == "yes")
                                        i.put("status", "included")
                                }
                                return obj(
                                    "start" to start,
                                    "zone" to zone,
                                    "accounts" to a,
                                    "reserve" to parse(reserve.ifBlank { "0" }),
                                    "partial" to partial,
                                    "first_plan" to initial,
                                    "schedules" to schedule,
                                )
                            }
                            BudgetReview(
                                vm,
                                "setup/preview",
                                listOf(quick, start, form.toMap(), partial, t, s, cash, capital, reserve, quickSavings),
                                ::setup,
                                quick = quick,
                            ) { review ->
                                val accounts = setup().list("accounts")
                                if (!quick) review.list("balances").forEachIndexed { index, b ->
                                    Line(
                                        accounts[index].text("name"),
                                        if (b.isNull("balance")) "Неизвестно"
                                        else amount(b.getLong("balance")),
                                    )
                                }
                                Action("Создать бюджет") { vm.save("setup", setup()) }
                            }
                            Line(if (quick) "Подробная настройка" else "Быстрый старт",
                                sub = if (quick) "Другие счета, зарплата, платежи и часовой пояс" else "Начать с одной карты") {
                                quick = !quick
                                vm.error.value = ""
                            }
                        }
                        Text(error)
                    }
                } else if (offline) {
                    Column(Modifier.systemBarsPadding().padding(20.dp)) {
                        Heading("Без сети · " + d.text("timestamp"))
                        Line(
                            "Ориентир на " + d.text("today"),
                            if (d.isNull("remaining")) amount(d.optLong("daily"))
                            else amount(d.getLong("remaining")),
                        )
                        Line("Сверх плана", amount(d.optLong("free")))
                        Action("Повторить") { vm.resume() }
                        Action("Выйти") { vm.logout() }
                    }
                } else {
                    val nav = rememberNavController()
                    val entry by nav.currentBackStackEntryAsState()
                    val page = entry?.destination?.route?.toIntOrNull() ?: 0
                    var sheet by remember { mutableStateOf("") }
                    var record by remember { mutableStateOf(obj()) }
                    fun open(s: String, r: JSONObject = obj()) {
                        vm.editingVersion = vm.state.value?.dashboard?.version
                        record = r
                        sheet = s
                        vm.error.value = ""
                    }
                    LaunchedEffect(sheet) {
                        while (isActive && sheet.isEmpty()) {
                            delay(60000)
                            vm.resume()
                        }
                    }
                    LaunchedEffect(uri, previewBatch) {
                        if ((uri != null || previewBatch != null) && sheet != "Выписка")
                            open("Выписка")
                    }
                    val pick =
                        rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) {
                            vm.autoFile = false
                            vm.file.value = it
                        }
                    val art = manga.xor(flag("swap"))
                    fun navigate(index: Int) {
                        nav.navigate(index.toString()) {
                            popUpTo("0") { saveState = true }
                            launchSingleTop = true
                            restoreState = true
                        }
                    }
                    val chooseFile = {
                        pick.launch(
                            arrayOf(
                                "application/pdf",
                                "text/csv",
                                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            )
                        )
                    }
                    Scaffold(bottomBar = { TabBar(page, ::navigate) }) { padding ->
                        Column(Modifier.padding(padding).padding(horizontal = 16.dp)) {
                            DashboardHeader(
                                page,
                                requireNotNull(current.dashboard),
                                vm,
                                ::open,
                                chooseFile,
                            )
                            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                            if (error.isNotBlank()) Text(error)
                            NavHost(nav, "0") {
                                for (i in titles.indices) composable(i.toString()) {
                                    Screen(i, current, vm, art, ::open, ::navigate, chooseFile)
                                }
                            }
                        }
                    }
                    if (sheet.isNotBlank()) {
                        val close = {
                            vm.autoFile = false
                            vm.editingVersion = null
                            sheet = ""
                            vm.file.value = null
                            vm.batch.value = null
                            vm.vault.remove("import")
                            vm.error.value = ""
                        }
                        ModalBottomSheet(
                            onDismissRequest = close,
                            sheetState =
                                rememberModalBottomSheetState(skipPartiallyExpanded = true),
                            containerColor = palette.surface,
                        ) {
                            Column(
                                Modifier.imePadding()
                                    .verticalScroll(rememberScrollState())
                                    .padding(horizontal = 20.dp)
                            ) {
                                Heading(sheet, size = 24)
                                if (private && sheet != "Маскот")
                                    Action("Показать суммы") { vm.setting("private", false) }
                                else
                                    key(sheet, record) {
                                        Sheet(sheet, record, d, vm, art, ::open, close)
                                    }
                                if (error.isNotBlank()) Text(error)
                                if (busy) LinearProgressIndicator()
                                Spacer(Modifier.height(32.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
