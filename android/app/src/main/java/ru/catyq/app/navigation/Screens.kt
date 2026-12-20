package ru.catyq.app

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.*
import androidx.datastore.preferences.core.booleanPreferencesKey
import java.time.*
import org.json.*

typealias Open = (String, JSONObject) -> Unit

@Composable
internal fun Screen(
    page: Int,
    state: DashboardState,
    vm: Model,
    art: Boolean,
    open: Open,
    navigate: (Int) -> Unit,
    pick: () -> Unit,
) {
    val settings by vm.settings.collectAsState()
    fun flag(k: String) = settings[booleanPreferencesKey(k)] == true
    val d = requireNotNull(state.dashboard)
    val hidden = LocalPrivacy.current
    val manga = LocalManga.current
    val current = d.serverDate.orEmpty().take(7)
    val period = YearMonth.parse(d.month)
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        if (page != 0) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                TextButton({ vm.selectMonth(period.minusMonths(1).toString()) }) { Text("‹ Назад") }
                TextButton({ vm.selectMonth("") }) { Text(period.toString()) }
                TextButton({ vm.selectMonth(period.plusMonths(1).toString()) }) { Text("Далее ›") }
            }
        }
        if (page == 2) {
            val today =
                if (current == period.toString()) LocalDate.parse(d.today) else period.atDay(2)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
                for (k in -1L..5L) {
                    val day = today.plusDays(k)
                    val selected = k == 0L
                    Column(
                        Modifier.weight(1f)
                            .background(
                                if (selected) MaterialTheme.colorScheme.primary
                                else Color.Transparent
                            )
                            .clickable { open("Событие", obj("date" to day.toString())) }
                            .padding(vertical = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        CompositionLocalProvider(
                            LocalContentColor provides
                                if (selected) MaterialTheme.colorScheme.onPrimary
                                else LocalContentColor.current
                        ) {
                            Caption(
                                day.dayOfWeek.getDisplayName(java.time.format.TextStyle.SHORT, ru)
                            )
                            Text(day.dayOfMonth.toString())
                        }
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }
        val reaction by vm.celebration.collectAsState()
        LaunchedEffect(page, d.version, hidden, d.hour) {
            if (
                page == 0 &&
                    !hidden &&
                    !flag("hide") &&
                    d.hour in 6..21 &&
                    !d.stale &&
                    period.toString() == current
            )
                vm.claim()
        }
        if (page < 4) {
            val active =
                !hidden && !d.stale && d.month == current && !state.plan.optBoolean("closed")
            val status = if (hidden) null else d.dayBudget?.dayStatus(d.shortage)
            val showStatus = active && !flag("hide") && reaction == null && d.mood != 6
            val caption =
                if (showStatus && status != null) status.label
                else moods.getOrNull(reaction ?: d.mood) ?: "Маскот"
            @Composable
            fun scene() =
                Hero(
                    d,
                    page,
                    !flag("hide"),
                    art,
                    reaction,
                    status,
                    !flag("static") && !d.stale,
                    { open("Расчёт", obj()) },
                    { open("Маскот", obj()) },
                )
            if (page == 0) {
                if (d.stale) Line("Данные устарели", "Обновить", click = pick)
                DashboardCard(hero = true) {
                    scene()
                    if (active && !flag("hide")) {
                        MascotStatus(d, caption)
                    }
                    d.dayBudget?.let {
                        BudgetOverview(
                            d,
                            it,
                            d.month == current && !state.plan.optBoolean("closed"),
                            open,
                        )
                        DayMeter(
                            it,
                            status,
                            active && !showStatus,
                            !d.stale && d.unknownAccounts == 0,
                            open,
                        )
                    }
                }
            } else scene()
        }

        when (page) {
            0 -> TodayScreen(state, vm, open, navigate, pick)
            1 -> OperationsScreen(state, open, pick)
            2 -> PlanningScreen(state, open)
            3 -> GoalsScreen(state, open)
            4 -> SettingsScreen(state, vm, open, pick, ::flag)
        }
        Spacer(Modifier.height(32.dp))
    }
}
