// SPDX-License-Identifier: GPL-3.0-only
package com.vyde.media.engine

import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType.Companion.toMediaType
import org.json.JSONArray
import org.schabi.newpipe.extractor.downloader.Downloader
import org.schabi.newpipe.extractor.downloader.Request
import org.schabi.newpipe.extractor.downloader.Response
import java.io.IOException
import java.util.concurrent.TimeUnit

object DiagnosticHttp : Downloader() {
  const val USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
  private val client = OkHttpClient.Builder().callTimeout(12, TimeUnit.SECONDS).build()
  @Volatile var deadline = 0L
  @Volatile var cancelled = false
  fun begin() { cancelled = false; deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(55) }
  fun cancel() { cancelled = true; client.dispatcher.cancelAll() }

  private fun executeBody(builder: okhttp3.Request.Builder): Triple<okhttp3.Response, String, Int> {
    if (cancelled || System.nanoTime() >= deadline) throw IOException("Diagnostic cancelled or timed out")
    val call = client.newCall(builder.build())
    call.timeout().timeout(minOf(TimeUnit.SECONDS.toNanos(12), deadline - System.nanoTime()).coerceAtLeast(1), TimeUnit.NANOSECONDS)
    return call.execute().use { response ->
      val body = response.body ?: throw IOException("Empty diagnostic response")
      if (body.contentLength() > 8 * 1024 * 1024) throw IOException("Diagnostic response exceeds limit")
      val buffer = okio.Buffer()
      val source = body.source()
      while (source.read(buffer, 8192) != -1L) {
        if (buffer.size > 8 * 1024 * 1024) throw IOException("Diagnostic response exceeds limit")
      }
      val text = buffer.readUtf8()
      Triple(response, text, response.code)
    }
  }

  override fun execute(request: Request): Response {
    val builder = okhttp3.Request.Builder().url(request.url()).header("User-Agent", USER_AGENT)
      .method(request.httpMethod(), request.dataToSend()?.toRequestBody())
    request.headers().forEach { (name, values) -> builder.removeHeader(name); values.forEach { builder.addHeader(name, it) } }
    val (response, text, code) = executeBody(builder)
    if (code == 429) throw IOException("Provider rate limit during diagnostic")
    return Response(code, response.message, response.headers.toMultimap(), text, response.request.url.toString())
  }

  fun botguardRequest(url: String, data: List<String>): String {
    require(url == "https://www.youtube.com/api/jnn/v1/Create" || url == "https://www.youtube.com/api/jnn/v1/GenerateIT")
    val (response, text, code) = executeBody(okhttp3.Request.Builder().url(url)
      .header("User-Agent", USER_AGENT).header("x-goog-api-key", "AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw")
      .header("x-user-agent", "grpc-web-javascript/0.1").header("Origin", "https://www.youtube.com")
      .post(JSONArray(data).toString().toRequestBody("application/json+protobuf".toMediaType())))
    if (code !in 200..299) throw IOException("Challenge service HTTP $code")
    return text
  }
}
