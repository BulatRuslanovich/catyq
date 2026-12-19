package ru.catyq.app

import android.app.Application
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.datastore.preferences.core.*
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import java.io.File
import java.security.KeyStore
import java.util.UUID
import java.util.concurrent.TimeUnit
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.*
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.*
import retrofit2.Retrofit
import retrofit2.http.*

val Application.settings by preferencesDataStore("display")

fun obj(vararg pairs: Pair<String, Any?>) = JSONObject(pairs.toMap())

fun JSONObject.list(key: String): List<JSONObject> {
    val a = optJSONArray(key) ?: return emptyList()
    return (0 until a.length()).map { a.getJSONObject(it) }
}

@Serializable data class Tokens(val access: String, val refresh: String)

interface Service {
    @GET
    suspend fun read(
        @Url url: String,
        @retrofit2.http.HeaderMap h: Map<String, String>,
    ): retrofit2.Response<ResponseBody>

    @POST
    suspend fun send(
        @Url url: String,
        @retrofit2.http.HeaderMap h: Map<String, String>,
        @Body body: RequestBody,
    ): retrofit2.Response<ResponseBody>

    @PUT
    suspend fun put(
        @Url url: String,
        @retrofit2.http.HeaderMap h: Map<String, String>,
        @Body body: RequestBody,
    ): retrofit2.Response<ResponseBody>

    @PATCH
    suspend fun edit(
        @Url url: String,
        @retrofit2.http.HeaderMap h: Map<String, String>,
        @Body body: RequestBody,
    ): retrofit2.Response<ResponseBody>
}

class Vault(private val app: Application) {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        return (store.getKey("catyq", null) as? SecretKey)
            ?: KeyGenerator.getInstance("AES", "AndroidKeyStore")
                .apply {
                    init(
                        KeyGenParameterSpec.Builder(
                                "catyq",
                                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                            )
                            .setBlockModes("GCM")
                            .setEncryptionPaddings("NoPadding")
                            .build()
                    )
                }
                .generateKey()
    }

    private fun file(name: String) = File(app.noBackupFilesDir, name)

    fun save(name: String, text: String) {
        val c = Cipher.getInstance("AES/GCM/NoPadding")
        c.init(Cipher.ENCRYPT_MODE, key())
        file(name).writeBytes(c.iv + c.doFinal(text.toByteArray()))
    }

    fun load(name: String) =
        runCatching {
                val bytes = file(name).readBytes()
                val c = Cipher.getInstance("AES/GCM/NoPadding")
                c.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
                String(c.doFinal(bytes, 12, bytes.size - 12))
            }
            .getOrNull()

    fun remove(name: String) {
        file(name).delete()
    }
}

class Model(val app: Application) : AndroidViewModel(app) {
    val vault = Vault(app)
    val state = MutableStateFlow<JSONObject?>(null)
    val batch = MutableStateFlow<JSONObject?>(null)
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
        viewModelScope.launch { app.settings.edit { it[booleanPreferencesKey(k)] = v } }
    }

    var url = vault.load("server") ?: ""
    private var token = ""
    private var pending: String? = vault.load("pending")
    private var period = ""
    var autoFile = false

    fun selectMonth(month: String) = task {
        val data = call("dashboard?month=" + month)
        period = month
        state.value = data
    }

    suspend fun report(month: String, days: String) = call("reports?month=$month&days=$days")

    suspend fun importDiff(id: String, choices: JSONObject) =
        call("imports/$id/preview", obj("version" to editingVersion, "data" to choices))

    private fun monthPath(path: String): String =
        if (period.isEmpty()) path else "$path?month=$period"

    private val client =
        OkHttpClient.Builder().followRedirects(false).readTimeout(40, TimeUnit.SECONDS).build()
    private val api =
        Retrofit.Builder()
            .baseUrl("https://localhost/")
            .client(client)
            .build()
            .create(Service::class.java)

    private fun clear() {
        cancelReminders(app)
        editingVersion = null
        token = ""
        state.value = null
        batch.value = null
        file.value = null
        offline.value = false
        pending = null
        period = ""
        listOf("refresh", "snapshot", "import", "pending", "request").forEach(vault::remove)
    }

    fun task(fn: suspend () -> Unit) {
        if (!busy.compareAndSet(false, true)) return
        error.value = ""
        viewModelScope.launch {
            try {
                fn()
            } catch (e: Exception) {
                error.value =
                    if (e is IllegalArgumentException) e.message ?: "Ошибка ввода"
                    else "Не удалось выполнить запрос. Проверьте сеть и повторите."
            } finally {
                busy.value = false
                ready.value = true
            }
        }
    }

    private suspend fun call(
        path: String,
        body: Any? = null,
        key: String = "",
        retry: Boolean = true,
        patch: Boolean = false,
    ): JSONObject {
        val headers =
            mapOf("X-Catyq" to "1", "Authorization" to "Bearer $token", "Idempotency-Key" to key)
        val target = "$url/api/v1/$path"
        val bytes = if (body is ByteArray) body else body.toString().toByteArray()
        val r =
            when {
                path.startsWith("plans/") && path.count { it == '/' } == 1 ->
                    api.put(target, headers, bytes.toRequestBody())
                body == null -> api.read(target, headers)
                patch -> api.edit(target, headers, bytes.toRequestBody())
                else -> api.send(target, headers, bytes.toRequestBody())
            }
        val data =
            withContext(Dispatchers.IO) {
                val raw = (r.body() ?: r.errorBody())!!.use { it.string() }
                if (r.isSuccessful) {
                    when {
                        path.substringBefore('?') == "dashboard" -> ApiContract.dashboard(raw)
                        key.isNotEmpty() -> ApiContract.receipt(raw)
                    }
                }
                JSONObject(raw)
            }
        if (r.code() == 409)
            throw IllegalArgumentException(
                "Данные изменились. Закройте форму и обновите сводку в разделе Ещё."
            )
        if (r.code() == 401) {
            if (retry && !path.startsWith("auth/") && vault.load("refresh") != null) {
                renew()
                return call(path, body, key, false, patch)
            }
            clear()
        }
        require(r.isSuccessful) { data.optString("message", "Ошибка сервера") }
        return data
    }

    private fun tokens(data: JSONObject) {
        val t = Json.decodeFromString<Tokens>(data.toString())
        token = t.access
        vault.save("refresh", t.refresh)
    }

    private suspend fun renew() {
        tokens(call("auth/refresh", obj("refresh" to vault.load("refresh"))))
    }

    fun login(address: String, password: String) = task {
        val next = address.trim().trimEnd('/')
        require(
            next.startsWith("https://") ||
                (BuildConfig.DEBUG &&
                    next.matches(Regex("http://(10[.]0[.]2[.]2|127[.]0[.]0[.]1|localhost):[0-9]+")))
        ) {
            "Укажите адрес HTTPS"
        }
        if (url != next) {
            val uri = file.value
            clear()
            file.value = uri
        }
        url = next
        vault.save("server", url)
        tokens(call("auth/login", obj("password" to password, "mobile" to true)))
        refresh()
    }

    fun logout() = task {
        try {
            call("auth/logout", obj())
        } finally {
            clear()
        }
    }

    fun resume() = task {
        try {
            if (token.isEmpty() && vault.load("refresh") != null) renew()
            if (token.isNotEmpty()) {
                refresh()
                vault.load("import")?.let { if (batch.value == null) resumeImport(it) }
            }
        } catch (e: java.io.IOException) {
            offline.value = true
            state.value =
                if (app.settings.data.first()[booleanPreferencesKey("lock")] == true)
                    vault.load("snapshot")?.let(::JSONObject)
                else null
            throw e
        }
    }

    private suspend fun refresh() {
        if (pending != null && requestId.isNotBlank()) {
            val ack = call("requests/$requestId")
            if (ApiContract.status(ack.toString()).version != null) {
                error.value = "Предыдущая операция сохранена"
                pending = null
                vault.remove("pending")
                vault.remove("request")
            }
        }
        val d = call(monthPath("dashboard"))
        state.value = d
        offline.value = false
        if (d.text("month") != d.text("server_date").take(7)) return
        if (!d.optBoolean("setup")) reminders(app, d, settings.value)
        if (settings.value[booleanPreferencesKey("lock")] == true && !d.optBoolean("setup")) {
            val s = obj("timestamp" to java.time.LocalDateTime.now().withNano(0).toString())
            for (k in listOf("daily", "free", "today", "days", "available")) s.put(k, d.get(k))
            vault.save("snapshot", s.toString())
        }
    }

    fun save(path: String, data: JSONObject, done: () -> Unit = {}) {
        val d = state.value ?: return
        if (offline.value || busy.value) return
        val payload = obj("version" to (editingVersion ?: d.getLong("version")), "data" to data)
        val fingerprint = monthPath(path) + payload.toString()
        if (pending != fingerprint || requestId.isBlank()) {
            pending = fingerprint
            requestId = UUID.randomUUID().toString()
            vault.save("request", requestId)
            vault.save("pending", fingerprint)
        }
        task {
            call(
                monthPath(path),
                payload,
                requestId,
                patch = path.startsWith("transactions/") || path.startsWith("events/"),
            )
            pending = null
            vault.remove("request")
            vault.remove("pending")
            vault.remove("import")
            batch.value = null
            file.value = null
            done()
            refresh()
        }
    }

    fun claim() =
        viewModelScope.launch {
            if (token.isEmpty() || offline.value || celebration.value != null) return@launch
            val event = runCatching { call("reactions/claim", obj()) }.getOrNull() ?: return@launch
            if (event.isNull("mood")) return@launch
            celebration.value = event.optInt("mood")
            delay(4000)
            celebration.value = null
        }

    private var requestId = vault.load("request") ?: ""

    fun export(uri: Uri, format: String) = task {
        call("dashboard")
        val r =
            api.read(
                "$url/api/v1/export?format=$format",
                mapOf("X-Catyq" to "1", "Authorization" to "Bearer $token"),
            )
        require(r.isSuccessful) { "Не удалось выгрузить данные" }
        withContext(Dispatchers.IO) {
            r.body()!!.use { body ->
                requireNotNull(app.contentResolver.openOutputStream(uri, "wt")).use { out ->
                    body.byteStream().copyTo(out)
                }
            }
        }
    }

    fun upload(account: String, totals: JSONObject) = task {
        val uri = file.value ?: return@task
        val bytes =
            withContext(Dispatchers.IO) {
                runCatching {
                        app.contentResolver.openInputStream(uri)?.use { it.readNBytes(20971521) }
                    }
                    .getOrNull()
            } ?: throw IllegalArgumentException("Выберите файл заново")
        require(bytes.size <= 20971520) { "Файл больше 20 МБ" }
        val ack =
            call(
                "imports?async=1&account=" +
                    Uri.encode(account) +
                    "&profile=" +
                    Uri.encode(totals.toString()),
                bytes,
            )
        val job = ack.getString("id")
        vault.save("import", job)
        resumeImport(job)
    }

    private suspend fun resumeImport(job: String) {
        repeat(100) {
            val result =
                try {
                    call("imports/" + job)
                } catch (e: IllegalArgumentException) {
                    vault.remove("import")
                    throw e
                }
            when (result.text("status")) {
                "ready" -> {
                    batch.value = result
                    return
                }
                "error" -> {
                    vault.remove("import")
                    throw IllegalArgumentException(result.text("message"))
                }
                else -> delay(400)
            }
        }
        throw IllegalArgumentException("Обработка продолжается. Повторите подключение.")
    }

    suspend fun preview(data: JSONObject): JSONObject =
        call(
            monthPath("scenarios/preview"),
            obj("version" to state.value!!.getLong("version"), "data" to data),
        )
}
