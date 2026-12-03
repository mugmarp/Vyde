// SPDX-License-Identifier: GPL-3.0-only
package com.vyde.media.engine

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.schabi.newpipe.extractor.downloader.Request
import java.io.IOException
import java.util.concurrent.TimeUnit

class DiagnosticHttpTest {
  private lateinit var server: MockWebServer
  @Before fun setup() { server = MockWebServer(); server.start(); DiagnosticHttp.begin() }
  @After fun cleanup() { DiagnosticHttp.cancel(); server.shutdown() }
  private fun request() = Request.Builder().get(server.url("/fixture").toString())
    .automaticLocalizationHeader(false).setHeader("X-Client", "fixture").build()
  @Test fun forwardsHeadersAndReadsShortBodiesWithoutWaitingForLimit() {
    server.enqueue(MockResponse().setBody("{\"ok\":true}"))
    assertEquals("{\"ok\":true}", DiagnosticHttp.execute(request()).responseBody())
    assertEquals("fixture", server.takeRequest().getHeader("X-Client"))
  }
  @Test fun cancellationAndExpiredDeadlinePreventRequests() {
    DiagnosticHttp.cancel()
    assertThrows(IOException::class.java) { DiagnosticHttp.execute(request()) }
    DiagnosticHttp.begin(); DiagnosticHttp.deadline = System.nanoTime() - 1
    assertThrows(IOException::class.java) { DiagnosticHttp.execute(request()) }
    assertEquals(0, server.requestCount)
  }
  @Test fun rejectsDeclaredOversizeBeforeConsumingBody() {
    server.enqueue(MockResponse().setHeader("Content-Length", 9 * 1024 * 1024))
    assertThrows(IOException::class.java) { DiagnosticHttp.execute(request()) }
  }
  @Test fun sharedDeadlineBoundsAnUnresponsiveServer() {
    server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
    DiagnosticHttp.deadline = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(500)
    assertThrows(IOException::class.java) { DiagnosticHttp.execute(request()) }
  }
}
