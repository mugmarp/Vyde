// SPDX-License-Identifier: GPL-3.0-only
// Lifecycle adapted from LibreTube; see THIRD_PARTY_NOTICES.md.
package com.vyde.media.engine.token

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import org.schabi.newpipe.extractor.NewPipe
import org.schabi.newpipe.extractor.services.youtube.InnertubeClientRequestInfo
import org.schabi.newpipe.extractor.services.youtube.PoTokenProvider
import org.schabi.newpipe.extractor.services.youtube.PoTokenResult
import org.schabi.newpipe.extractor.services.youtube.YoutubeParsingHelper

class DiagnosticPoTokenProvider(private val context: Context) : PoTokenProvider {
  @Volatile private var disposed = false
  @Volatile private var generator: PoTokenWebView? = null
  private var visitor: String? = null
  @Volatile var stage = "not-requested"
    private set
  @Volatile var generated = 0
    private set
  fun beginResolution() { stage = "not-requested"; generated = 0 }
  @Synchronized override fun getWebClientPoToken(videoId: String): PoTokenResult? = runBlocking {
    check(!disposed) { "Diagnostic runtime closed" }
    withTimeout(25000) {
      try {
        if (generator == null || generator!!.isExpired()) {
          stage = "visitor"
          val request = InnertubeClientRequestInfo.ofWebClient()
          request.clientInfo.clientVersion = YoutubeParsingHelper.getClientVersion()
          visitor = YoutubeParsingHelper.getVisitorDataFromInnertube(request, NewPipe.getPreferredLocalization(),
            NewPipe.getPreferredContentCountry(), YoutubeParsingHelper.getYouTubeHeaders(), YoutubeParsingHelper.YOUTUBEI_V1_URL, null, false)
          stage = "challenge"
          generator?.let { withContext(Dispatchers.Main) { it.close() } }
          val created = withContext(Dispatchers.Main) { PoTokenWebView.newPoTokenGenerator(context) }
          if (disposed) { withContext(Dispatchers.Main) { created.close() }; error("Diagnostic runtime closed") }
          generator = created
        }
        stage = "mint"
        val token = generator!!.generatePoToken(videoId)
        generated++
        stage = "generated"
        PoTokenResult(requireNotNull(visitor), token, token)
      } catch (error: Exception) {
        stage = "failed"
        generator?.let { withContext(kotlinx.coroutines.NonCancellable + Dispatchers.Main) { it.close() } }
        generator = null; visitor = null
        // No provider response bodies, tokens, visitor IDs or signed URLs in errors/logs.
        throw IllegalStateException("Web challenge generation failed (${error.javaClass.simpleName})")
      }
    }
  }
  fun close() {
    disposed = true
    android.os.Handler(android.os.Looper.getMainLooper()).post { generator?.close(); generator = null; visitor = null }
  }
  override fun getWebEmbedClientPoToken(videoId: String?): PoTokenResult? = null
  override fun getAndroidClientPoToken(videoId: String?): PoTokenResult? = null
  override fun getIosClientPoToken(videoId: String?): PoTokenResult? = null
}
