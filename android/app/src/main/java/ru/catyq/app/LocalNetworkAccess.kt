package ru.catyq.app

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.Channel

internal class LocalNetworkDenied :
    IOException(
        "Для подключения разрешите доступ к устройствам поблизости в настройках Catyq и повторите вход."
    )

/** Model.task serializes sign-in and restore, including the system permission dialog. */
internal class LocalNetworkAccess(private val granted: () -> Boolean) {
    constructor(
        context: Context
    ) : this({
        Build.VERSION.SDK_INT < 37 ||
            context.checkSelfPermission(Manifest.permission.ACCESS_LOCAL_NETWORK) ==
                PackageManager.PERMISSION_GRANTED
    })

    val requests = Channel<Unit>(Channel.CONFLATED)
    private var pending: CompletableDeferred<Boolean>? = null

    fun result(granted: Boolean) {
        pending?.complete(granted)
    }

    suspend fun check(server: ServerAddress, prompt: Boolean = true) {
        if (!server.local || granted()) return
        // After permission revocation, keep the offline summary and let the owner retry.
        if (!prompt) throw LocalNetworkDenied()
        val answer = CompletableDeferred<Boolean>()
        pending = answer
        try {
            requests.send(Unit)
            if (!answer.await()) throw LocalNetworkDenied()
        } finally {
            pending = null
        }
    }
}
