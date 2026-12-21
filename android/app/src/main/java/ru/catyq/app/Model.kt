package ru.catyq.app

import android.app.Application
import android.net.Uri
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import org.json.*

val Application.settings by preferencesDataStore("display")

class Model(val app: Application) : AndroidViewModel(app) {
    val vault = Vault(app)
    internal val network = LocalNetworkAccess(app)
    internal val state = MutableStateFlow<DashboardState?>(null)
    internal val batch = MutableStateFlow<ApiContract.Batch?>(null)
    val file = MutableStateFlow<Uri?>(null)
    val error = MutableStateFlow("")
    val busy = MutableStateFlow(false)
    val celebration = MutableStateFlow<Int?>(null)
    var editingVersion: Long? = null
    val offline = MutableStateFlow(false)
    val ready = MutableStateFlow(false)
    val settings =
        app.settings.data.stateIn(viewModelScope, SharingStarted.Eagerly, emptyPreferences())

    fun setting(k: String, v: Boolean) {
        viewModelScope.launch {
            val prefs = app.settings.edit { it[booleanPreferencesKey(k)] = v }
            if (k == "bill" || k == "stale") {
                if (!v) cancelReminder(app, k)
                state.value
                    ?.raw
                    ?.takeIf { it.has("server_date") }
                    ?.let { reminders(app, it, prefs) }
            }
        }
    }

    private val session = SessionManager(vault, ::clear)
    private val budget = BudgetRepository(session, vault)
    private val imports = ImportRepository(app, session, vault)
    val url
        get() = session.url

    private var period = ""
    var autoFile = false

    fun selectMonth(month: String) = task {
        val data = budget.dashboard("dashboard?month=" + month)
        period = month.takeUnless { it == data.raw.text("server_date").take(7) }.orEmpty()
        state.value = data
    }

    internal fun visit(month: String, id: String, open: Open) = task {
        val next = budget.dashboard("dashboard?month=$month")
        period = month.takeUnless { it == next.raw.text("server_date").take(7) }.orEmpty()
        state.value = next
        val event = next.raw.list("items").find { it.text("id") == id }
        val transaction = next.raw.list("rows").find { it.text("id") == id }
        when {
            event != null -> open("Событие", event)
            transaction != null -> open("Операция", transaction)
            else -> open("Бюджет", next.plan)
        }
    }

    internal suspend fun balanceHistory(before: Long?): ApiContract.BalanceHistory {
        val cursor = before?.let { "?before=$it" }.orEmpty()
        return ApiContract.balanceHistory(session.call("history/balances$cursor").toString())
    }

    internal suspend fun comparison(month: String, other: String) =
        ApiContract.comparison(
            session.call("reports/comparison?month=$month&compare=$other").toString()
        )

    suspend fun importDiff(id: String, choices: JSONObject) =
        session.call("imports/$id/preview", obj("version" to editingVersion, "data" to choices))

    private fun monthPath(path: String): String =
        if (period.isEmpty()) path else "$path?month=$period"

    private fun clear() {
        cancelReminders(app)
        editingVersion = null
        state.value = null
        batch.value = null
        file.value = null
        offline.value = false
        period = ""
    }

    fun task(fn: suspend () -> Unit) {
        if (!busy.compareAndSet(false, true)) return
        error.value = ""
        viewModelScope.launch {
            try {
                fn()
            } catch (cancelled: kotlinx.coroutines.CancellationException) {
                throw cancelled
            } catch (e: Exception) {
                error.value =
                    if (e is IllegalArgumentException || e is LocalNetworkDenied)
                        e.message ?: "Ошибка ввода"
                    else "Не удалось выполнить запрос. Проверьте сеть и повторите."
            } finally {
                busy.value = false
                ready.value = true
            }
        }
    }

    fun login(address: String, password: String, allowLocalHttp: Boolean = false) = task {
        val next = ServerAddress.parse(address, allowLocalHttp)
        network.check(next)
        if (url != next.base) {
            val uri = file.value
            session.clear()
            file.value = uri
        }
        session.login(next, password)
        refresh()
    }

    fun logout() = task {
        try {
            session.call("auth/logout", obj())
        } finally {
            session.clear()
        }
    }

    fun resume(foreground: Boolean = false) = task {
        if (foreground) ready.value = false
        try {
            session.restore { network.check(it, prompt = !foreground) }
            if (session.signedIn) {
                refresh()
                vault.load("import")?.let {
                    if (batch.value == null) batch.value = imports.resume(it)
                }
            }
        } catch (e: java.io.IOException) {
            offline.value = true
            state.value =
                if (app.settings.data.first()[booleanPreferencesKey("lock")] == true)
                    vault.load("snapshot")?.let { DashboardState(null, JSONObject(it)) }
                else null
            throw e
        }
    }

    private suspend fun refresh() {
        if (budget.confirmed()) error.value = "Предыдущая операция сохранена"
        val current = budget.dashboard(monthPath("dashboard"))
        val d = current.raw
        state.value = current
        offline.value = false
        if (!d.optBoolean("setup")) reminders(app, d, app.settings.data.first())
        if (d.text("month") != d.text("server_date").take(7)) return
        if (settings.value[booleanPreferencesKey("lock")] == true && !d.optBoolean("setup")) {
            val s = obj("timestamp" to java.time.LocalDateTime.now().withNano(0).toString())
            for (k in listOf("daily", "free", "today", "days", "available")) s.put(k, d.get(k))
            current.dashboard?.dayBudget?.let { s.put("remaining", it.remaining) }
            vault.save("snapshot", s.toString())
        }
    }

    fun save(path: String, data: JSONObject, done: () -> Unit = {}) =
        change(path, data, false, done)

    fun removeTransaction(id: String, done: () -> Unit) =
        change("transactions/$id", obj("id" to id), true, done)

    private fun change(path: String, data: JSONObject, delete: Boolean, done: () -> Unit) {
        val d = state.value?.dashboard ?: return
        if (offline.value || busy.value) return
        val version = editingVersion ?: d.version
        task {
            budget.save(monthPath(path), version, data, delete)
            vault.remove("import")
            batch.value = null
            file.value = null
            done()
            refresh()
        }
    }

    fun claim() =
        viewModelScope.launch {
            if (!session.signedIn || offline.value || celebration.value != null) return@launch
            val event =
                runCatching { session.call("reactions/claim", obj()) }.getOrNull() ?: return@launch
            if (event.isNull("mood")) return@launch
            celebration.value = event.optInt("mood")
            delay(4000)
            celebration.value = null
        }

    fun export(uri: Uri, format: String, month: String = "") = task {
        session.export(app, uri, format, month)
        android.widget.Toast.makeText(app, "Файл сохранён", android.widget.Toast.LENGTH_SHORT)
            .show()
    }

    fun upload(account: String, totals: JSONObject) = task {
        val uri = file.value ?: return@task
        batch.value = imports.upload(uri, account, totals)
    }

    suspend fun preview(data: JSONObject, path: String = "scenarios/preview"): JSONObject =
        session.call(
            if (path == "setup/preview") "$path?month=" + data.text("start").take(7)
            else monthPath(path),
            obj(
                "version" to (editingVersion ?: requireNotNull(state.value?.dashboard).version),
                "data" to data,
            ),
        )
}
