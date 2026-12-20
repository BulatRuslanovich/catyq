package ru.catyq.app

import java.net.InetAddress
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

/** One connection is bound to the exact server approved on the sign-in screen. */
internal class ServerAddress private constructor(val url: HttpUrl) {
    val base = url.toString().trimEnd('/')
    val local =
        isPrivateV4(url.host) ||
            url.host.endsWith(".local") ||
            url.host.startsWith("169.254.") ||
            localV6.containsMatchIn(url.host) ||
            ('.' !in url.host && ':' !in url.host && url.host != "localhost")

    fun accepts(request: HttpUrl) =
        request.scheme == url.scheme && request.host == url.host && request.port == url.port

    fun acceptsHttpPeer(peer: InetAddress?) =
        peer != null &&
            !url.isHttps &&
            (peer.hostAddress == url.host || (url.host == "localhost" && peer.isLoopbackAddress))

    companion object {
        private val httpAddress = Regex("http://([0-9.]+|localhost)(?::[0-9]{1,5})?/?")
        private val localV6 = Regex("^(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):")

        private fun isPrivateV4(host: String): Boolean {
            val parts = host.split('.')
            if (parts.size != 4) return false
            val octets =
                parts.map {
                    val value = it.toIntOrNull() ?: return false
                    if (value !in 0..255 || it != value.toString()) return false
                    value
                }
            return when (octets[0]) {
                10 -> true
                172 -> octets[1] in 16..31
                192 -> octets[1] == 168
                else -> false
            }
        }

        fun parse(address: String, allowLocalHttp: Boolean = false): ServerAddress {
            val text = address.trim()
            val url = text.toHttpUrlOrNull()
            require(
                url != null &&
                    text.startsWith("${url.scheme}://") &&
                    text.none { it.isWhitespace() || it == '\\' } &&
                    url.username.isEmpty() &&
                    url.password.isEmpty() &&
                    url.query == null &&
                    url.fragment == null
            ) {
                "Укажите адрес сервера с https:// или http:// без логина и параметров"
            }
            if (!url.isHttps) {
                require(httpAddress.matchEntire(text)?.groupValues?.get(1) == url.host) {
                    "Для HTTP укажите локальный IPv4 и порт без пути"
                }
                if (
                    !(BuildConfig.DEBUG && url.host in setOf("localhost", "127.0.0.1", "10.0.2.2"))
                ) {
                    require(isPrivateV4(url.host)) { "Для внешнего сервера нужен HTTPS" }
                    require(allowLocalHttp) { "Разрешите HTTP только в доверенной локальной сети" }
                }
            }
            return ServerAddress(url)
        }
    }
}
