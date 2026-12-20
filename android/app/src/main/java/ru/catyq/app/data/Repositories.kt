package ru.catyq.app

import android.app.Application
import android.net.Uri
import java.util.UUID
import kotlinx.coroutines.*
import org.json.*

internal class BudgetRepository(private val session: SessionManager, private val vault: Vault) {
    suspend fun dashboard(path: String): DashboardState {
        val raw = session.call(path)
        return withContext(Dispatchers.Default) {
            DashboardState(ApiContract.dashboard(raw.toString()), raw)
        }
    }

    suspend fun confirmed(): Boolean {
        val key = vault.load("request") ?: return false
        if (vault.load("pending") == null) return false
        val ack = session.call("requests/$key")
        if (ApiContract.status(ack.toString()).version == null) return false
        forget()
        return true
    }

    private fun forget() {
        vault.remove("pending")
        vault.remove("request")
    }

    suspend fun save(path: String, version: Long, data: JSONObject, delete: Boolean) {
        val payload = obj("version" to version, "data" to data)
        val mutation =
            when {
                delete -> Mutation.DELETE
                path.startsWith("transactions/") || path.startsWith("events/") -> Mutation.EDIT
                else -> Mutation.DEFAULT
            }
        if (!delete && path.substringBefore('?').substringBefore('/') == "transactions")
            ApiContract.change(payload.toString())
        val fingerprint = (if (delete) "DELETE " else "") + path + payload.toString()
        val previous = vault.load("request")
        val key =
            if (previous != null && vault.load("pending") == fingerprint) previous
            else {
                // A crash between writes must never pair an old body with another request.
                vault.remove("request")
                vault.save("pending", fingerprint)
                UUID.randomUUID().toString().also { vault.save("request", it) }
            }
        session.call(path, payload, key, mutation = mutation)
        forget()
    }
}

internal class ImportRepository(
    private val app: Application,
    private val session: SessionManager,
    private val vault: Vault,
) {
    suspend fun upload(uri: Uri, account: String, totals: JSONObject): ApiContract.Batch {
        val bytes =
            withContext(Dispatchers.IO) {
                runCatching {
                        app.contentResolver.openInputStream(uri)?.use { it.readNBytes(20971521) }
                    }
                    .getOrNull()
            } ?: throw IllegalArgumentException("Выберите файл заново")
        require(bytes.size <= 20971520) { "Файл больше 20 МБ" }
        val ack =
            session.call(
                "imports?async=1&account=" +
                    Uri.encode(account) +
                    "&profile=" +
                    Uri.encode(totals.toString()),
                bytes,
            )
        val job = ack.getString("id")
        vault.save("import", job)
        return resume(job)
    }

    suspend fun resume(job: String): ApiContract.Batch {
        repeat(100) {
            val result =
                try {
                    session.call("imports/" + job)
                } catch (e: IllegalArgumentException) {
                    vault.remove("import")
                    throw e
                }
            when (result.text("status")) {
                "ready" -> {
                    return ApiContract.batch(result.toString())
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
}
