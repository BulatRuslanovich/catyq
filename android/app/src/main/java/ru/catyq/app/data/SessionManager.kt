package ru.catyq.app

import android.app.Application
import android.net.Uri
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.json.*

@Serializable data class Tokens(val access: String, val refresh: String)

internal class SessionManager(private val vault: Vault, private val onExpired: () -> Unit) {
    private val api = Api()
    var url = vault.load("server") ?: ""
    private var token = ""

    val signedIn
        get() = token.isNotEmpty()

    fun clear() {
        token = ""
        listOf("refresh", "snapshot", "import", "pending", "request").forEach(vault::remove)
        onExpired()
    }

    suspend fun restore() {
        if (!signedIn && vault.load("refresh") != null) renew()
    }

    suspend fun login(next: String, password: String) {
        require(
            next.startsWith("https://") ||
                (BuildConfig.DEBUG &&
                    next.matches(Regex("http://(10[.]0[.]2[.]2|127[.]0[.]0[.]1|localhost):[0-9]+")))
        ) {
            "Укажите адрес HTTPS"
        }
        url = next
        vault.save("server", url)
        tokens(call("auth/login", obj("password" to password, "mobile" to true)))
    }

    suspend fun call(
        path: String,
        body: Any? = null,
        key: String = "",
        retry: Boolean = true,
        mutation: Mutation = Mutation.DEFAULT,
    ): JSONObject {
        val r = api.request(url, token, path, body, key, mutation)
        val data =
            withContext(Dispatchers.IO) {
                val raw =
                    requireNotNull(r.body() ?: r.errorBody()) { "Пустой ответ сервера" }
                        .use { it.string() }
                if (r.isSuccessful) {
                    when {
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
                return call(path, body, key, false, mutation)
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

    suspend fun export(app: Application, uri: Uri, format: String, month: String) {
        val path =
            if (format == "pdf") "reports/monthly.pdf?month=$month" else "export?format=$format"
        call("dashboard")
        val r =
            api.service.read(
                "$url/api/v1/$path",
                mapOf("X-Catyq" to "1", "Authorization" to "Bearer $token"),
            )
        require(r.isSuccessful) { "Не удалось выгрузить данные" }
        withContext(Dispatchers.IO) {
            requireNotNull(r.body()) { "Не удалось выгрузить данные" }
                .use { body ->
                    require(format != "pdf" || body.contentType()?.subtype == "pdf") {
                        "Не удалось создать отчёт"
                    }
                    requireNotNull(app.contentResolver.openOutputStream(uri, "wt")).use { out ->
                        body.byteStream().copyTo(out)
                    }
                }
        }
    }
}
