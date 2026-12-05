package com.vyde.media.download

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import java.io.File

class TransferEngineTest {
  private lateinit var server: MockWebServer
  private lateinit var file: File
  private var saved = TransferCheckpoint()
  private val content = "abcdefghijklmnopqrst"
  @Before fun setup() { server = MockWebServer(); server.start(); file = File.createTempFile("vyde-transfer", ".part"); saved = TransferCheckpoint() }
  @After fun cleanup() { server.shutdown(); file.delete() }
  private fun response(body: String = content) = MockResponse().setBody(body).setHeader("Content-Type", "video/mp4").setHeader("ETag", "\"v1\"")
  private fun run(active: () -> Boolean = { true }) = TransferEngine().transfer(TransferSource(server.url("/media").toString(), emptyMap(), 20, "video/mp4"), file, saved, active) { saved = it }

  @Test fun interruptedConnectionResumesOnlyWithMatchingStrongValidator() {
    server.enqueue(response().setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY))
    assertThrows(NetworkFailure::class.java) { run() }
    assertTrue(saved.bytes in 1..19)
    val offset = saved.bytes.toInt()
    server.enqueue(response(content.substring(offset)).setResponseCode(206).setHeader("Content-Range", "bytes $offset-19/20"))
    val complete = run(); assertEquals(20L, complete.bytes); assertEquals(content, file.readText())
    server.takeRequest(); val resumed = server.takeRequest(); assertEquals("bytes=$offset-", resumed.getHeader("Range")); assertEquals("\"v1\"", resumed.getHeader("If-Range"))
  }
  @Test fun fullyCheckpointedMediaNeedsNoNetworkEvenWithoutAValidator() {
    file.writeText(content); saved = TransferCheckpoint(20, 20)
    assertEquals(20L, run().bytes); assertEquals(0, server.requestCount)
  }
  @Test fun partialBytesWithoutAValidatorAreDiscardedOnRetry() {
    server.enqueue(response().removeHeader("ETag").setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY))
    assertThrows(NetworkFailure::class.java) { run() }; assertEquals(0L, saved.bytes)
    server.enqueue(response()); run(); server.takeRequest(); assertNull(server.takeRequest().getHeader("Range")); assertEquals(content, file.readText())
  }
  @Test fun ignoredRangeIsTruncatedBeforeWritingFullResponse() {
    file.writeText("abcdefghij"); saved = TransferCheckpoint(10, 20, "\"v1\"")
    server.enqueue(response(content.reversed()).setHeader("ETag", "\"v2\""))
    run(); assertEquals(content.reversed(), file.readText()); assertEquals(20L, file.length())
  }
  @Test fun changedValidatorOnPartialResponseForcesFreshRequest() {
    file.writeText("abcdefghij"); saved = TransferCheckpoint(10, 20, "\"v1\"")
    server.enqueue(response("0123456789").setResponseCode(206).setHeader("Content-Range", "bytes 10-19/20").setHeader("ETag", "\"v2\""))
    server.enqueue(response(content.reversed()).setHeader("ETag", "\"v2\""))
    run(); server.takeRequest(); assertNull(server.takeRequest().getHeader("Range")); assertEquals(content.reversed(), file.readText())
  }
  @Test fun redirectTargetsCannotAuthorizeAppendingWithAReusedValidator() {
    file.writeText("abcdefghij"); saved = TransferCheckpoint(10, 20, "\"v1\"")
    server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/different-resource"))
    server.enqueue(response("0123456789").setResponseCode(206).setHeader("Content-Range", "bytes 10-19/20"))
    server.enqueue(MockResponse().setResponseCode(302).setHeader("Location", "/different-resource"))
    server.enqueue(response(content.reversed()))
    run(); assertEquals(content.reversed(), file.readText())
    server.takeRequest(); server.takeRequest(); assertNull(server.takeRequest().getHeader("Range"))
  }
  @Test fun uncommittedCrashTailIsTrimmedToDurableCheckpoint() {
    file.writeText(content); saved = TransferCheckpoint(10, 20, "\"v1\"")
    server.enqueue(response(content.substring(10)).setResponseCode(206).setHeader("Content-Range", "bytes 10-19/20"))
    run(); assertEquals(content, file.readText()); assertEquals(20L, file.length())
  }
  @Test fun mismatchedRangesCannotAppendOrComplete() {
    file.writeText("abcdefghij"); saved = TransferCheckpoint(10, 20, "\"v1\"")
    server.enqueue(response(content.substring(10)).setResponseCode(206).setHeader("Content-Range", "bytes 9-18/20"))
    assertThrows(InvalidResponse::class.java) { run() }; assertEquals("abcdefghij", file.readText())
  }
  @Test fun qualifiedLastModifiedCanResumeWhenNoEntityTagExists() {
    val modified = "Wed, 01 Jan 2020 00:00:00 GMT"
    file.writeText("abcdefghij"); saved = TransferCheckpoint(10, 20, null, modified)
    server.enqueue(response(content.substring(10)).removeHeader("ETag").setResponseCode(206).setHeader("Content-Range", "bytes 10-19/20")
      .setHeader("Last-Modified", modified).setHeader("Date", "Wed, 01 Jan 2020 00:02:00 GMT"))
    run(); assertEquals(modified, server.takeRequest().getHeader("If-Range")); assertEquals(content, file.readText())
  }
  @Test fun weakTagsAndUnqualifiedDatesAreNotResumeValidators() {
    assertNull(TransferEngine.strongEtag("W/\"v1\""))
    assertNull(TransferEngine.strongEtag("\"bad\"tag\""))
    assertNull(TransferEngine.strongEtag("\"bad\ttag\""))
    assertNull(TransferEngine.strongLastModified("Wed, 01 Jan 2020 00:00:00 GMT", "Wed, 01 Jan 2020 00:00:01 GMT"))
    assertNull(TransferEngine.strongLastModified("not-a-date", "Wed, 01 Jan 2020 00:02:00 GMT"))
  }
  @Test fun retryAfterAndExpiredLinksHaveDistinctRecoveryPaths() {
    server.enqueue(response().setResponseCode(429).setHeader("Retry-After", "120"))
    val error = assertThrows(NetworkFailure::class.java) { run() }; assertEquals(120000L, error.retryAfterMs)
    server.enqueue(response().setResponseCode(403)); assertEquals(403, assertThrows(SourceRequired::class.java) { run() }.status)
  }
  @Test fun cancellationDoesNotProduceACompletion() {
    server.enqueue(response()); assertThrows(TransferStopped::class.java) { run { false } }; assertEquals(0, server.requestCount)
  }
  @Test fun errorDocumentsAndTruncatedBodiesAreNotAccepted() {
    server.enqueue(MockResponse().setBody("<html>blocked</html>").setHeader("Content-Type", "text/html"))
    assertThrows(InvalidResponse::class.java) { run() }
    server.enqueue(response().setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY)); assertThrows(NetworkFailure::class.java) { run() }
  }
  @Test fun containerValidationRejectsRenamedOrMislabelledOutputs() {
    val mp4 = byteArrayOf(0, 0, 0, 20) + "ftypisom".toByteArray()
    assertTrue(MediaValidation.matchesContainer(mp4, "video/mp4"))
    assertFalse(MediaValidation.matchesContainer("OggSdata".toByteArray(), "video/mp4"))
    assertTrue(MediaValidation.matchesContainer("OggSdata".toByteArray(), "audio/ogg"))
    assertFalse(MediaValidation.matchesContainer("<html>error</html>".toByteArray(), "audio/mpeg"))
  }

}
