package ru.catyq.app

import java.io.IOException
import java.net.Proxy
import java.util.concurrent.TimeUnit
import okhttp3.*
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.*
import retrofit2.Retrofit
import retrofit2.http.*

fun obj(vararg pairs: Pair<String, Any?>) = JSONObject(pairs.toMap())

fun JSONObject.list(key: String): List<JSONObject> {
    val a = optJSONArray(key) ?: return emptyList()
    return (0 until a.length()).map { a.getJSONObject(it) }
}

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

    @HTTP(method = "DELETE", hasBody = true)
    suspend fun remove(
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

internal enum class Mutation {
    DEFAULT,
    EDIT,
    DELETE,
}

internal class Api(server: ServerAddress, builder: OkHttpClient.Builder = OkHttpClient.Builder()) {
    private val client =
        builder
            .followRedirects(false)
            .readTimeout(40, TimeUnit.SECONDS)
            .addInterceptor { chain ->
                if (!server.accepts(chain.request().url))
                    throw IOException("Адрес сервера изменился")
                chain.proceed(chain.request())
            }
            .apply {
                if (!server.url.isHttps) {
                    proxy(Proxy.NO_PROXY)
                    addNetworkInterceptor { chain ->
                        val peer = chain.connection()?.route()?.socketAddress?.address
                        if (!server.acceptsHttpPeer(peer))
                            throw IOException("Соединение с другим узлом заблокировано")
                        chain.proceed(chain.request())
                    }
                }
            }
            .build()
    private val service =
        Retrofit.Builder()
            .baseUrl("${server.base}/api/v1/")
            .client(client)
            .build()
            .create(Service::class.java)

    suspend fun request(
        token: String,
        path: String,
        body: Any?,
        key: String,
        mutation: Mutation,
    ): retrofit2.Response<ResponseBody> {
        val headers =
            mapOf("X-Catyq" to "1", "Authorization" to "Bearer $token", "Idempotency-Key" to key)
        val bytes = if (body is ByteArray) body else body.toString().toByteArray()
        return when {
            path.startsWith("plans/") && path.count { it == '/' } == 1 ->
                service.put(path, headers, bytes.toRequestBody())
            body == null -> service.read(path, headers)
            Mutation.DELETE == mutation -> service.remove(path, headers, bytes.toRequestBody())
            Mutation.EDIT == mutation -> service.edit(path, headers, bytes.toRequestBody())
            else -> service.send(path, headers, bytes.toRequestBody())
        }
    }
}
