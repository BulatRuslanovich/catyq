package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.unit.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import org.json.*

typealias Open = (String, JSONObject) -> Unit

@Composable
internal fun gutter() =
    if (with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp() } < 380.dp)
        12.dp
    else 16.dp

@Composable
internal fun Screen(
    page: Int,
    state: DashboardState,
    vm: Model,
    art: Boolean,
    open: Open,
    navigate: (Int) -> Unit,
    planDate: String = "",
    selectDay: (String) -> Unit = {},
    pick: () -> Unit,
) {
    val settings by vm.settings.collectAsState()
    fun flag(k: String) = settings[booleanPreferencesKey(k)] == true
    val d = requireNotNull(state.dashboard)
    val hidden = LocalPrivacy.current
    val current = d.serverDate.orEmpty().take(7)
    val show = !flag("hide")
    val reaction by vm.celebration.collectAsState()
    LaunchedEffect(page, d.version, hidden, d.hour, show) {
        if (page == 0 && !hidden && show && d.hour in 6..21 && !d.stale && d.month == current)
            vm.claim()
    }
    val space = gutter()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        if (page == 0) {
            if (d.stale)
                Box(Modifier.padding(horizontal = space)) {
                    Line("Данные устарели", "Обновить", click = pick)
                }
            val fullBleed = !art && !LocalManga.current && show && !d.stale
            val past = d.month < current
            Column(Modifier.padding(horizontal = if (fullBleed) 0.dp else space)) {
                Hero(
                    d,
                    show,
                    art,
                    reaction,
                    !flag("static") && !d.stale,
                    { open("Расчёт", obj()) },
                    { open("Маскот", obj()) },
                    fullBleed,
                    if (state.raw.isNull("result")) null else state.raw.optLong("result"),
                )
            }
            Column(Modifier.padding(horizontal = space)) {
                if (!past && !hidden) d.dayBudget?.let { Shortfall(it, open, show) }
                if (
                    !hidden &&
                        show &&
                        !d.stale &&
                        d.month == current &&
                        !state.plan.optBoolean("closed")
                ) {
                    MascotStatus(d, reaction)
                }
                if (!past)
                    d.dayBudget?.let {
                        BudgetOverview(
                            d,
                            it,
                            d.month == current && !state.plan.optBoolean("closed"),
                            open,
                        )
                        DayMeter(it, open)
                    }
                TodayScreen(state, vm, open, navigate, pick, selectDay)
            }
        } else
            Column(Modifier.padding(horizontal = space)) {
                Heading(titles[page], Modifier.padding(bottom = 16.dp), 29)
                if ((page == 1 || page == 4) && (d.partialMonth || d.book.partial)) {
                    Text(
                        (if (d.book.partial) "Учтён только основной счёт. " else "") +
                            "Неполный месяц. В отчёте только записанные операции.",
                        Modifier.padding(bottom = 16.dp),
                        fontSize = 14.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (page == 2) {
                    WeekStrip(d, planDate, selectDay)
                    Spacer(Modifier.height(14.dp))
                }
                if (page in 2..4) SectionBanner(d, page, show)
                when (page) {
                    1 -> OperationsScreen(state, open, pick)
                    2 -> PlanningScreen(state, open, planDate, selectDay)
                    3 -> GoalsScreen(state, open)
                    4 -> SettingsScreen(state, vm, open, pick, ::flag)
                }
            }
        Spacer(Modifier.height(32.dp))
    }
}
