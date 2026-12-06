package com.vyde.media.download

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.SystemClock
import android.os.Bundle
import android.view.View
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.vyde.media.PlatformAudioProcessor
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class WorkerHarnessActivity : Activity() {
  val drawn = CountDownLatch(1)
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val content = View(this); setContentView(content)
    content.viewTreeObserver.addOnDrawListener { drawn.countDown() }
  }
}

@RunWith(AndroidJUnit4::class)
class WorkerAndAudioIntegrationTest {
  private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
  private val context get() = instrumentation.targetContext
  private lateinit var downloads: NativeDownloads
  private var activity: Activity? = null
  private val temporary = mutableListOf<File>()
  @Before fun setup() {
    check(context.packageName == "com.vyde.media.test")
    downloads = NativeDownloads.get(context); downloads.clearAll()
  }
  @After fun cleanup() {
    try { if (::downloads.isInitialized) downloads.clearAll() }
    finally {
      activity?.let { current -> instrumentation.runOnMainSync { current.finish() } }
      temporary.forEach { it.delete() }; Thread.interrupted()
    }
  }
  private fun file(suffix: String): File = File.createTempFile("vyde-aac-", suffix, context.cacheDir).also { temporary.add(it) }
  private data class Samples(val digest: String, val count: Int, val span: Long)
  private fun samples(file: File): Samples {
    val extractor = MediaExtractor()
    try {
      extractor.setDataSource(file.path)
      assertEquals(1, extractor.trackCount)
      assertEquals("audio/mp4a-latm", extractor.getTrackFormat(0).getString(MediaFormat.KEY_MIME))
      extractor.selectTrack(0)
      val digest = MessageDigest.getInstance("SHA-256"); val buffer = ByteBuffer.allocate(1024 * 1024)
      var count = 0; var first = -1L; var last = -1L
      while (true) {
        buffer.clear(); val size = extractor.readSampleData(buffer, 0); if (size < 0) break
        val packet = ByteArray(size); buffer.position(0); buffer.get(packet)
        if (first < 0) first = extractor.sampleTime
        digest.update(ByteBuffer.allocate(12).putInt(size).putLong(extractor.sampleTime - first).array()); digest.update(packet)
        assertTrue(extractor.sampleTime >= last); last = extractor.sampleTime; count++
        if (!extractor.advance()) break
      }
      assertTrue(count > 1); assertTrue(last > first)
      return Samples(digest.digest().joinToString("") { "%02x".format(it) }, count, last - first)
    } finally { extractor.release() }
  }
  @Test fun aacDemuxPreservesEncodedSamplesAndTiming() {
    val input = file(".mp4"); AacFixture.create(input)
    val output = file(".m4a"); check(output.delete())
    val before = samples(input)
    val result = PlatformAudioProcessor.extractAudio(input, output)
    MediaValidation.check(output, true, "audio/mp4")
    assertEquals(before, samples(output)); assertEquals(output.length(), result["sizeBytes"])
  }
  @Test fun interruptedAacProcessingRemovesItsPartialOutput() {
    val input = file(".mp4"); AacFixture.create(input)
    val output = file(".m4a"); check(output.delete())
    try {
      Thread.currentThread().interrupt()
      assertThrows(InterruptedException::class.java) { PlatformAudioProcessor.extractAudio(input, output) }
    } finally { Thread.interrupted() }
    assertFalse(output.exists()); assertTrue(input.isFile)
  }
  private fun foreground() {
    instrumentation.uiAutomation.grantRuntimePermission(context.packageName, Manifest.permission.POST_NOTIFICATIONS)
    activity = instrumentation.startActivitySync(Intent(context, WorkerHarnessActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    instrumentation.waitForIdleSync()
    assertTrue("Test activity did not become visible", (activity as WorkerHarnessActivity).drawn.await(10, TimeUnit.SECONDS))
  }
  private fun completedInput(name: String, valid: Boolean): DownloadRow {
    val data = JSONObject().apply {
      put("videoId", "abcdefghijk"); put("fileName", name)
      put("uri", "https://127.0.0.1:9/must-not-be-requested"); put("expiresAt", 1)
      put("processing", "extract-audio")
      put("catalogue", JSONObject().put("title", "Worker fixture").put("format", "audio").put("mimeType", "audio/mp4"))
    }
    val row = downloads.store.insert(name, data); val claimed = downloads.store.begin(row.id)
    val part = downloads.store.part(row)
    if (valid) AacFixture.create(part) else part.writeText("not-a-media-file")
    java.io.FileOutputStream(part, true).use { it.fd.sync() }
    downloads.store.checkpoint(row.id, claimed.run, TransferCheckpoint(part.length(), part.length()))
    downloads.store.state(row.id, "paused")
    return requireNotNull(downloads.store.row(row.id))
  }
  private fun awaitWorker(id: Int): DownloadRow {
    val deadline = SystemClock.elapsedRealtime() + 45000
    while (SystemClock.elapsedRealtime() < deadline) {
      val row = requireNotNull(downloads.store.row(id))
      if (row.status in listOf("completed", "failed", "needs-source") && downloads.running[id] == null) return row
      if (row.status == "paused") fail("Android refused scheduling: ${row.error}")
      SystemClock.sleep(50)
    }
    error("Scheduled worker did not finish: ${downloads.store.row(id)?.status}")
  }
  @Test fun scheduledWorkerProcessesCheckpointedAacAndPublishesValidatedOutput() {
    val row = completedInput("scheduled.m4a", true)
    val before = samples(downloads.store.part(row))
    foreground(); downloads.resume(row.id)
    val finished = awaitWorker(row.id)
    assertEquals("completed: ${finished.error}", "completed", finished.status)
    val output = downloads.store.output(finished)
    MediaValidation.check(output, true, "audio/mp4"); assertEquals(before, samples(output))
    assertFalse(downloads.store.part(finished).exists()); assertFalse(downloads.store.processed(finished).exists())
    assertFalse(finished.data.has("uri")); assertFalse(finished.data.has("headers"))
  }
  @Test fun scheduledWorkerRejectsInvalidCachedInputWithoutPublishing() {
    val row = completedInput("invalid-scheduled.m4a", false)
    foreground(); downloads.resume(row.id)
    val finished = awaitWorker(row.id)
    assertEquals("failed", finished.status); assertFalse(downloads.store.output(finished).exists())
    assertFalse(downloads.store.processed(finished).exists())
  }
}
