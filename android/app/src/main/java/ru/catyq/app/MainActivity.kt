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
import androidx.compose.ui.layout.ContentScale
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
                unlocked = true
                vm.resume()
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
                            unlocked = true
                            vm.resume()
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
        "Зарплата пришла",
        "Близко к лимиту",
        "Перерасход",
        "Цель достигнута",
        "Сладких снов",
    )
val mangaLocal = staticCompositionLocalOf { true }
val privateLocal = staticCompositionLocalOf { false }

@Composable fun amount(n: Long) = if (privateLocal.current) "••••" else money(n)

@Composable
fun Heading(s: String, size: Int = 18, mod: Modifier = Modifier) {
    Text(
        s,
        mod,
        fontSize = size.sp,
        lineHeight = (size + 5).sp,
        fontWeight = FontWeight.Black,
        fontStyle = if (mangaLocal.current || s == "Catyq") FontStyle.Italic else FontStyle.Normal,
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
        if (mangaLocal.current)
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
        shape = RoundedCornerShape(if (mangaLocal.current) 0.dp else 22.dp),
    ) {
        Text(
            label,
            fontWeight = FontWeight.Bold,
            fontStyle = if (mangaLocal.current) FontStyle.Italic else FontStyle.Normal,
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
fun Pic(name: String, desc: String?, mod: Modifier) {
    val context = LocalContext.current
    val res =
        remember(name) { context.resources.getIdentifier(name, "drawable", context.packageName) }
    if (res != 0) Image(painterResource(res), desc, mod, contentScale = ContentScale.Crop)
}

@Composable
fun Hero(
    d: JSONObject,
    index: Int,
    show: Boolean,
    art: Boolean,
    reaction: Int?,
    motion: Boolean,
    calc: () -> Unit,
    gallery: () -> Unit,
) {
    val isHome = index == 0
    val free = d.optLong("free")
    val deficit = free < 0 && !privateLocal.current
    val price =
        amount(
            when (index) {
                1 -> d.optLong("gross")
                2 -> free
                3 -> d.optLong("capital")
                else -> if (deficit) -free else d.optLong("daily")
            }
        )
    val date = LocalDate.parse(d.getString("today"))
    val scene =
        if (privateLocal.current || d.optBoolean("stale")) 0 else reaction ?: d.optInt("mood")
    val h = d.optInt("hour")
    val time =
        when (h) {
            in 6..9 -> 0
            in 10..17 -> 1
            in 18..21 -> 2
            else -> 3
        }
    val image =
        when (index) {
            1 -> "m2"
            2 -> "m7"
            3 -> "m5"
            4 -> "m3"
            else -> if (art) "m$scene" else "c$scene${date.monthValue%12/3}$time"
        }
    val c = LocalContentColor.current
    val visible =
        show &&
            (isHome || mangaLocal.current) &&
            LocalDensity.current.fontScale <= 1.05f &&
            price.length <= 10
    val shape = RoundedCornerShape(if (mangaLocal.current) 0.dp else 16.dp)
    Box(
        Modifier.fillMaxWidth()
            .heightIn(min = if (isHome) 174.dp else 110.dp)
            .clip(shape)
            .then(
                if (mangaLocal.current) Modifier.border(2.dp, c)
                else Modifier.background(MaterialTheme.colorScheme.surfaceVariant)
            )
    ) {
        if (visible)
            Box(Modifier.matchParentSize()) {
                val scale =
                    if (isHome && motion && android.animation.ValueAnimator.areAnimatorsEnabled()) {
                        rememberInfiniteTransition(label = "Маскот")
                            .animateFloat(
                                1f,
                                1.035f,
                                infiniteRepeatable(tween(2100), RepeatMode.Reverse),
                                label = "Дыхание",
                            )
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
                    if (isHome && !privateLocal.current) moods[scene] else null,
                    Modifier.align(Alignment.CenterEnd)
                        .fillMaxHeight()
                        .fillMaxWidth(if (isHome) .48f else .38f)
                        .clip(edge)
                        .graphicsLayer {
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
                if (isHome && reaction != null && !privateLocal.current) {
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
                        if (deficit) "Дефицит"
                        else if (d.text("month") != d.text("server_date").take(7))
                            "План · " + d.text("month")
                        else "Сегодня · " + dateLabel(date.toString())
                }
            )
            Heading(price, if (price.length <= 6) 40 else 27)
            if (isHome) {
                Caption(
                    if (deficit) "Расходы и резервы выше бюджета"
                    else "Осталось дней · " + d.optInt("days")
                )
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
    val d = data
    CompositionLocalProvider(mangaLocal provides manga, privateLocal provides private) {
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
                        Heading("Catyq", 38)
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
                            var capital by remember { mutableStateOf("95000") }
                            var partial by remember { mutableStateOf(false) }
                            Line("Только Т-Банк", if (partial) "Да" else "Нет") {
                                partial = !partial
                            }
                            Field("Т-Банк ₽", t, true) { t = it }
                            if (!partial) Field("Сбер ₽", s, true) { s = it }
                            Field("Накопительный счёт ₽", capital, true) { capital = it }
                            val plan = d.getJSONObject("plan")
                            val form = remember { mutableStateMapOf<String, String>() }
                            val start = form["start"] ?: d.text("month") + "-01"
                            val zone = form["zone"] ?: "Europe/Moscow"
                            Field("Начало учёта ГГГГ-ММ-ДД", start) { form["start"] = it }
                            Field("Часовой пояс", zone) { form["zone"] = it }
                            var edit by remember { mutableStateOf(false) }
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
                                    Field("Дата ГГГГ-ММ-ДД", form["date" + k] ?: "") {
                                        form["date" + k] = it
                                    }
                            }
                            val limits = plan.getJSONObject("limits")
                            limits.keys().forEach { k -> input(k, k, limits.getLong(k)) }
                            input("target", "Накопления", plan.optLong("target"))
                            Action("Создать бюджет") {
                                runCatching {
                                        LocalDate.parse(start)
                                        val schedule = JSONObject(plan.toString())
                                        schedule.list("items").forEach { i ->
                                            val k = i.text("id")
                                            form[k]?.let { i.put("amount", parse(it)) }
                                            form["date" + k]
                                                ?.takeIf { it.isNotBlank() }
                                                ?.let {
                                                    i.put("date", LocalDate.parse(it).toString())
                                                }
                                        }
                                        form["target"]?.let { schedule.put("target", parse(it)) }
                                        limits.keys().forEach { k ->
                                            form[k]?.let {
                                                schedule.getJSONObject("limits").put(k, parse(it))
                                            }
                                        }
                                        fun account(id: String, name: String, v: String) =
                                            obj(
                                                "id" to id,
                                                "name" to name,
                                                "date" to start,
                                                "opening" to
                                                    v.takeIf { it.isNotBlank() }?.let(::parse),
                                                "kind" to if (id == "save") "saving" else "card",
                                            )
                                        val a =
                                            JSONArray()
                                                .put(account("t", "Т-Банк", t))
                                                .put(account("save", "Накопительный счёт", capital))
                                        if (!partial) a.put(account("s", "Сбер", s))
                                        vm.save(
                                            "setup",
                                            obj(
                                                "start" to start,
                                                "zone" to zone,
                                                "accounts" to a,
                                                "partial" to partial,
                                                "schedules" to schedule,
                                            ),
                                        )
                                    }
                                    .onFailure { vm.error.value = "Проверьте суммы" }
                            }
                        }
                        Text(error)
                    }
                } else if (offline) {
                    Column(Modifier.systemBarsPadding().padding(20.dp)) {
                        Heading("Без сети · " + d.text("timestamp"))
                        Line("Ориентир на " + d.text("today"), amount(d.optLong("daily")))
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
                        vm.editingVersion = d.getLong("version")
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
                            Row(Modifier.navigationBarsPadding().fillMaxWidth().border(1.dp, fg)) {
                                titles.forEachIndexed { i, title ->
                                    val active = page == i
                                    Column(
                                        Modifier.weight(1f)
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
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                        )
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
                                    24,
                                    Modifier.weight(1f),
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
                                    Screen(i, d, vm, art, ::open) {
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
                                Heading(sheet, 24)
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
