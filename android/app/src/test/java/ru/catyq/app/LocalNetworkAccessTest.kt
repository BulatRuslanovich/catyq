package ru.catyq.app

import kotlinx.coroutines.*
import org.junit.Assert.*
import org.junit.Test

class LocalNetworkAccessTest {
    private val home = ServerAddress.parse("http://192.168.1.13:8787", allowLocalHttp = true)

    @Test
    fun publicServersAndGrantedConnectionsSkipTheDialog() = runBlocking {
        val remote = LocalNetworkAccess { error("Public servers need no local permission") }
        remote.check(ServerAddress.parse("https://budget.example.org"), prompt = false)
        val allowed = LocalNetworkAccess { true }
        allowed.check(home, prompt = false)
        assertTrue(remote.requests.tryReceive().isFailure)
        assertTrue(allowed.requests.tryReceive().isFailure)
    }

    @Test
    fun revokedPermissionBlocksAutomaticResumeWithoutPrompting() = runBlocking {
        val access = LocalNetworkAccess { false }
        val result = runCatching { access.check(home, prompt = false) }
        assertTrue(result.exceptionOrNull() is LocalNetworkDenied)
        assertTrue(access.requests.tryReceive().isFailure)
    }

    @Test
    fun denialBlocksSignInAndManualRetryCanSucceed() = runBlocking {
        val access = LocalNetworkAccess { false }
        withTimeout(5000) {
            val first = async { runCatching { access.check(home) } }
            access.requests.receive()
            assertFalse(first.isCompleted)
            access.result(false)
            assertTrue(first.await().exceptionOrNull() is LocalNetworkDenied)

            val retry = async { access.check(home) }
            access.requests.receive()
            assertFalse(retry.isCompleted)
            access.result(true)
            retry.await()
        }
    }
}
