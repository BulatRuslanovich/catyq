package ru.catyq.app

import java.net.InetAddress
import okhttp3.HttpUrl.Companion.toHttpUrl
import org.junit.Assert.*
import org.junit.Test

class ServerAddressTest {
    @Test
    fun httpNeedsConsentAndIsBoundToOneServer() {
        val url = "http://192.168.1.13:8787"
        assertThrows(IllegalArgumentException::class.java) { ServerAddress.parse(url) }
        val server = ServerAddress.parse(" $url/ ", true)
        assertEquals(url, server.base)
        assertTrue(server.local)
        assertTrue(server.acceptsHttpPeer(InetAddress.getByName("192.168.1.13")))
        assertFalse(server.acceptsHttpPeer(InetAddress.getByName("192.168.1.14")))
        assertFalse(server.acceptsHttpPeer(InetAddress.getByName("203.0.113.1")))
        assertFalse(server.acceptsHttpPeer(null))
        assertTrue(server.accepts("$url/api/v1/auth/login".toHttpUrl()))
        assertTrue(server.accepts("$url/api/v1/export?format=csv".toHttpUrl()))
        for (other in
            listOf(
                "http://192.168.1.13:8082",
                "http://192.168.1.14:8787",
                "http://example.org",
                "https://192.168.1.13:8787",
            )) assertFalse(server.accepts(other.toHttpUrl()))
    }

    @Test
    fun onlyPrivateIpv4LiteralsAreAllowedOverHttp() {
        for (ip in listOf("10.0.0.1", "172.16.0.1", "172.31.255.254", "192.168.0.2")) assertTrue(
            ServerAddress.parse("http://$ip", true).local
        )
        for (host in
            listOf(
                "0.0.0.0",
                "169.254.1.1",
                "100.64.0.1",
                "172.15.255.255",
                "172.32.0.1",
                "192.169.1.1",
                "8.8.8.8",
                "[::1]",
                "10.0.0.256",
                "10.0.0.00",
                "10.1",
                "010.0.0.1",
                "0x0a.0.0.1",
                "10.0.0.1.",
                "10.0.0.1.example.org",
                "box.local",
                "10.0.0.1@example.org",
                "example.org@10.0.0.1",
                "10.0.0.1:0",
                "10.0.0.1:65536",
                "10.0.0.1/api/v1",
                "10.0.0.1?user=p",
                "10.0.0.1#x",
                "10.0.0.1\\@example.org",
            )) {
            assertThrows(host, IllegalArgumentException::class.java) {
                ServerAddress.parse("http://$host", true)
            }
        }
    }

    @Test
    fun httpsKeepsProxyPathsAndNeverDowngrades() {
        val server = ServerAddress.parse("https://budget.example.org/proxy/")
        assertEquals("https://budget.example.org/proxy", server.base)
        assertFalse(server.local)
        assertFalse(server.accepts("http://budget.example.org:443".toHttpUrl()))
        assertTrue(ServerAddress.parse("https://home.local").local)
        assertTrue(ServerAddress.parse("https://192.168.1.13").local)
        assertTrue(ServerAddress.parse("https://[fd00::1]").local)
        for (invalid in
            listOf(
                "192.168.1.13:8787",
                "file:///data",
                "https://",
                "https://x:y@host",
            )) assertThrows(IllegalArgumentException::class.java) {
            ServerAddress.parse(invalid, true)
        }
    }

    @Test
    fun emulatorAndLoopbackRemainAvailableForDebugTests() {
        for (host in listOf("localhost", "127.0.0.1", "10.0.2.2")) {
            val url = "http://$host:8000"
            if (BuildConfig.DEBUG) {
                assertEquals(url, ServerAddress.parse(url).base)
            } else {
                assertThrows(IllegalArgumentException::class.java) { ServerAddress.parse(url) }
                if (host != "10.0.2.2")
                    assertThrows(IllegalArgumentException::class.java) {
                        ServerAddress.parse(url, allowLocalHttp = true)
                    }
            }
        }
        assertThrows(IllegalArgumentException::class.java) {
            ServerAddress.parse("http://192.168.1.13:8787")
        }
    }
}
