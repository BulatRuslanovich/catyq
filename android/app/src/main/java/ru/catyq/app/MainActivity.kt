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
        fontWeight = FontWeight.Black,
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
    Row(
        Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Heading(s)
        Spacer(Modifier.width(10.dp))
        val c = LocalContentColor.current
        if (LocalManga.current)
            Canvas(Modifier.weight(1f).height(14.dp)) {
                var x = 0f
                while (x < size.width) {
                    var y = 0f
                    while (y < size.height) {
                        drawCircle(c.copy(alpha = .3f), .8.dp.toPx(), Offset(x, y))
                        y += 4.dp.toPx()
                    }
                    x += 4.dp.toPx()
                }
            }
    }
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
        shape = RoundedCornerShape(if (LocalManga.current) 0.dp else 22.dp),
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
    val c = LocalContentColor.current
    val visible =
        show &&
            (isHome || LocalManga.current) &&
            LocalDensity.current.fontScale <= 1.05f &&
            price.length <= 10
    val shape = RoundedCornerShape(if (LocalManga.current) 0.dp else 16.dp)
    Box(
        Modifier.fillMaxWidth()
            .heightIn(min = if (isHome) 174.dp else 110.dp)
            .clip(shape)
            .then(
                if (LocalManga.current) Modifier.border(2.dp, c)
                else Modifier.background(MaterialTheme.colorScheme.surfaceVariant)
            )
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
                val edge = GenericShape { size, _ ->
                    moveTo(size.width * .16f, 0f)
                    lineTo(size.width, 0f)
                    lineTo(size.width, size.height)
                    lineTo(0f, size.height)
                    close()
                }
                Pic(
                    image,
                    if (isHome && !LocalPrivacy.current) moods[scene] else null,
                    Modifier.align(Alignment.CenterEnd)
                        .fillMaxHeight()
                        .fillMaxWidth(if (isHome) .48f else .38f)
                        .clip(edge)
                        .graphicsLayer {
                            alpha = fade.value
                            scaleX = scale.value
                            scaleY = scale.value
                        }
                        .drawWithContent {
                            drawContent()
                            drawLine(
                                c,
                                Offset(size.width * .16f, 0f),
                                Offset(0f, size.height),
                                4.dp.toPx(),
                            )
                        }
                        .clickable { gallery() },
                )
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
            Modifier.fillMaxWidth(if (visible) .56f else 1f).clickable { calc() }.padding(11.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Caption(
                when (index) {
                    1 -> "Расходы"
                    2 -> "Сверх плана"
                    3 -> "Всего накоплено"
                    else ->
                        if (d.month != d.serverDate.orEmpty().take(7)) "План · " + d.month
                        else "Осталось на сегодня"
                }
            )
            Heading(
                if (isHome && d.dayBudget == null) "Нет данных" else price,
                size =
                    when {
                        price.length <= 6 -> 40
                        price.length <= 10 -> 30
                        else -> 23
                    },
            )
            if (isHome) {
                Caption(d.dayBudget?.let { periodLabel(d.salary, it.days) } ?: "Сверьте счета")
                Text(
                    "Как посчитано ›",
                    Modifier.rotate(-4f).border(1.dp, c, RoundedCornerShape(50)).padding(8.dp),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                )
            }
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
    val fg =
        if (manga) {
            if (dark) Color(0xfffafafa) else Color(0xff101010)
        } else if (dark) Color(0xfff2f6ff) else Color(0xff152842)
    val bg = if (!dark) Color.White else if (manga) Color(0xff181818) else Color(0xff162039)
    val palette =
        (if (dark) darkColorScheme() else lightColorScheme()).copy(
            surface = bg,
            onSurface = fg,
            background = bg,
            onBackground = fg,
            primary = if (manga) fg else if (dark) Color(0xff93b5ff) else Color(0xff245bed),
            onPrimary = bg,
            surfaceVariant = if (dark) Color(0xff27344a) else Color(0xffedf3fc),
        )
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
        MaterialTheme(colorScheme = palette) {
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
                            Heading("Первый месяц")
                            var t by remember { mutableStateOf("") }
                            var s by remember { mutableStateOf("") }
                            var capital by remember { mutableStateOf("") }
                            var cash by remember { mutableStateOf("") }
                            var reserve by remember { mutableStateOf("") }
                            Caption(
                                "Введите фактические остатки. Оставьте неизвестные суммы пустыми."
                            )
                            var partial by remember { mutableStateOf(false) }
                            Line("Только основная карта", if (partial) "Да" else "Нет") {
                                partial = !partial
                            }
                            Field("Основная карта ₽", t, true) { t = it }
                            if (!partial) Field("Вторая карта ₽", s, true) { s = it }
                            Field("Накопительный счёт ₽", capital, true) { capital = it }
                            Field("Наличные ₽", cash, true) { cash = it }
                            Field("Оставить в резерве ₽", reserve, true) { reserve = it }
                            Caption("Эту сумму Catyq исключит из бюджета на повседневные расходы.")
                            val plan = d.getJSONObject("plan")
                            val form = remember { mutableStateMapOf<String, String>() }
                            val start = form["start"] ?: d.text("today")
                            val zone = form["zone"] ?: "Europe/Moscow"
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
                            fun setup(): JSONObject {
                                LocalDate.parse(start)
                                val schedule = JSONObject(plan.toString())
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
                                listOf(form.toMap(), partial, t, s, cash, capital, reserve),
                                ::setup,
                            ) { review ->
                                val accounts = setup().list("accounts")
                                review.list("balances").forEachIndexed { index, b ->
                                    Line(
                                        accounts[index].text("name"),
                                        if (b.isNull("balance")) "Неизвестно"
                                        else amount(b.getLong("balance")),
                                    )
                                }
                                Action("Создать бюджет") { vm.save("setup", setup()) }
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
                    Scaffold(
                        bottomBar = {
                            BoxWithConstraints(Modifier.navigationBarsPadding().fillMaxWidth()) {
                                // Longer tab names need more room, especially with larger system
                                // fonts.
                                val labelSize =
                                    with(LocalDensity.current) {
                                        (maxWidth / 25f).toSp().value.coerceAtMost(11f).sp
                                    }
                                Row(Modifier.fillMaxWidth().border(1.dp, fg)) {
                                    titles.forEachIndexed { i, title ->
                                        val active = page == i
                                        Column(
                                            Modifier.weight(
                                                    when (i) {
                                                        0 -> 1.18f
                                                        1 -> 1.34f
                                                        4 -> 0.76f
                                                        else -> 0.86f
                                                    }
                                                )
                                                .clip(
                                                    GenericShape { sz, _ ->
                                                        val w = if (manga) sz.width * .09f else 0f
                                                        moveTo(w, 0f)
                                                        lineTo(sz.width, 0f)
                                                        lineTo(sz.width - w, sz.height)
                                                        lineTo(0f, sz.height)
                                                        close()
                                                    }
                                                )
                                                .background(if (active) palette.primary else bg)
                                                .clickable {
                                                    nav.navigate(i.toString()) {
                                                        popUpTo("0") { saveState = true }
                                                        launchSingleTop = true
                                                        restoreState = true
                                                    }
                                                }
                                                .padding(vertical = 10.dp),
                                            horizontalAlignment = Alignment.CenterHorizontally,
                                        ) {
                                            val tint = if (active) bg else fg
                                            Icon(
                                                painterResource(
                                                    listOf(
                                                        R.drawable.home,
                                                        R.drawable.transfers,
                                                        R.drawable.calendar,
                                                        R.drawable.target,
                                                        R.drawable.more,
                                                    )[i]
                                                ),
                                                null,
                                                tint = tint,
                                            )
                                            Text(
                                                title,
                                                color = tint,
                                                fontSize = labelSize,
                                                fontWeight = FontWeight.Bold,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    ) { padding ->
                        Column(Modifier.padding(padding).padding(horizontal = 20.dp)) {
                            Row(
                                Modifier.fillMaxWidth().heightIn(min = 64.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Heading(
                                    if (page == 0) "Catyq" else titles[page],
                                    Modifier.weight(1f),
                                    size = 24,
                                )
                                IconButton({ vm.setting("private", !private) }) {
                                    Icon(
                                        painterResource(
                                            if (private) R.drawable.hidden else R.drawable.eye
                                        ),
                                        "Приватность",
                                    )
                                }
                                IconButton(
                                    { open("Операция") },
                                    Modifier.background(palette.primary),
                                ) {
                                    Text("+", fontSize = 26.sp, color = bg)
                                }
                            }
                            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                            if (error.isNotBlank()) Text(error)
                            NavHost(nav, "0") {
                                for (i in titles.indices) composable(i.toString()) {
                                    Screen(i, current, vm, art, ::open) {
                                        pick.launch(
                                            arrayOf(
                                                "application/pdf",
                                                "text/csv",
                                                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                            )
                                        )
                                    }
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
                            containerColor = bg,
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
