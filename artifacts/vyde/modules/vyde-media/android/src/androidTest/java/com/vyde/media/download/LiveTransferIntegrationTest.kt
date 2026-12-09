package com.vyde.media.download

import android.Manifest
import android.app.Activity
import android.app.Notification
import android.app.NotificationManager
import android.app.job.JobScheduler
import android.app.job.JobParameters
import android.os.ParcelFileDescriptor
import java.io.File
import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class LiveTransferIntegrationTest {
  private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
  private val context get() = instrumentation.targetContext
  private lateinit var downloads: NativeDownloads
  private var activity: Activity? = null
  private val client = OkHttpClient.Builder().readTimeout(5, TimeUnit.SECONDS).build()
  private val base = "https://10.0.2.2:9443"
  @Before fun setup() {
    check(context.packageName == "com.vyde.media.test")
    downloads = NativeDownloads.get(context); downloads.clearAll()
    instrumentation.uiAutomation.grantRuntimePermission(context.packageName, Manifest.permission.POST_NOTIFICATIONS)
    activity = instrumentation.startActivitySync(Intent(context, WorkerHarnessActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    instrumentation.waitForIdleSync()
    assertTrue((activity as WorkerHarnessActivity).drawn.await(10, TimeUnit.SECONDS))
  }
  @After fun cleanup() {
    try { if (::downloads.isInitialized) downloads.clearAll() }
    finally { activity?.let { current -> instrumentation.runOnMainSync { current.finish() } }; client.connectionPool.evictAll(); client.dispatcher.executorService.shutdown() }
  }
  private fun json(path: String): JSONObject = client.newCall(Request.Builder().url(base + path).build()).execute().use { response ->
    check(response.isSuccessful); JSONObject(requireNotNull(response.body).string())
  }
  private data class Transfer(val id: Int, val session: String, val expected: String)
  private fun start(mode: String): Transfer {
    val info = json("/info"); val session = UUID.randomUUID().toString()
    val result = downloads.enqueue(mapOf<String, Any?>(
      "videoId" to "abcdefghijk", "fileName" to "$mode-$session.wav", "uri" to "$base/media/$mode/$session",
      "expectedBytes" to info.getLong("size"), "expectedMimeType" to "audio/wav",
      "catalogue" to mapOf("title" to "Live HTTPS fixture", "format" to "audio")
    ), downloads.epoch())
    return Transfer((result["id"] as Number).toInt(), session, info.getString(if (mode == "change") "shaV2" else "shaV1"))
  }
  private fun checkpoint(id: Int): DownloadRow {
    val end = SystemClock.elapsedRealtime() + 30000
    while (SystemClock.elapsedRealtime() < end) {
      val row = requireNotNull(downloads.store.row(id))
      if (row.status == "downloading" && row.checkpoint.bytes in 1 until row.checkpoint.total) return row
      check(row.status !in listOf("failed", "paused", "needs-source", "completed")) { "No live checkpoint: ${row.status}: ${row.error}" }
      SystemClock.sleep(25)
    }
    error("No durable live checkpoint")
  }
  private fun complete(transfer: Transfer, timeoutMs: Long = 90000): DownloadRow {
    val end = SystemClock.elapsedRealtime() + timeoutMs
    while (SystemClock.elapsedRealtime() < end) {
      val row = requireNotNull(downloads.store.row(transfer.id))
      if (row.status == "completed" && downloads.running[row.id] == null) {
        val output = downloads.store.output(row)
        val hash = output.inputStream().use { input -> val digest = MessageDigest.getInstance("SHA-256"); val buffer = ByteArray(65536); while (true) { val size = input.read(buffer); if (size < 0) break; digest.update(buffer, 0, size) }; digest.digest().joinToString("") { "%02x".format(it) } }
        assertEquals(transfer.expected, hash); MediaValidation.check(output, true)
        assertFalse(downloads.store.part(row).exists()); return row
      }
      check(row.status !in listOf("failed", "paused", "needs-source")) { "Transfer stopped: ${row.status}: ${row.error}" }
      SystemClock.sleep(50)
    }
    val row = requireNotNull(downloads.store.row(transfer.id))
    val scheduler = context.getSystemService(JobScheduler::class.java).forNamespace("vyde-downloads")
    val job = scheduler.getPendingJob(710000 + transfer.id)
    val snapshot = JSONObject().put("id", row.id).put("status", row.status).put("bytes", row.checkpoint.bytes)
      .put("total", row.checkpoint.total).put("failures", row.failures).put("nextRetry", row.nextRetry)
      .put("now", System.currentTimeMillis()).put("running", downloads.running[row.id] != null)
      .put("pendingJob", job != null).put("initialBackoff", job?.initialBackoffMillis)
    android.util.Log.e("VydeIntegration", snapshot.toString())
    val directory = File(context.getExternalFilesDir(null), "integration-failures").apply { mkdirs() }
    val dump = instrumentation.uiAutomation.executeShellCommand("dumpsys jobscheduler")
    val schedulerDump = ParcelFileDescriptor.AutoCloseInputStream(dump).bufferedReader().use { it.readText() }
    File(directory, "timeout-${row.id}.txt").writeText(snapshot.toString() + "\n" + schedulerDump)
    // Gradle uninstalls this target: retain the pre-cleanup scheduler state in logcat too.
    schedulerDump.chunked(3000).forEachIndexed { index, chunk -> android.util.Log.e("VydeSchedulerDump", "id=${row.id} chunk=$index $chunk") }
    error("Transfer did not complete: ${row.status}; pendingJob=${job != null}; failures=${row.failures}")
  }
  private fun pause(transfer: Transfer): DownloadRow {
    checkpoint(transfer.id); downloads.pause(transfer.id)
    val paused = requireNotNull(downloads.store.row(transfer.id))
    assertEquals("paused", paused.status); assertNull(downloads.running[transfer.id])
    assertFalse(downloads.store.output(paused).exists()); assertTrue(paused.checkpoint.bytes > 0)
    return paused
  }
  @Test fun interruptedHttpsBodyRetriesWithValidatedRange() {
    val transfer = start("drop"); complete(transfer)
    val requests = json("/state/${transfer.session}").getJSONArray("requests")
    assertTrue(requests.length() >= 2); assertTrue(requests.getJSONObject(0).isNull("range"))
    val resumed = requests.getJSONObject(1)
    assertTrue(resumed.getString("range").removePrefix("bytes=").removeSuffix("-").toLong() > 0)
    assertEquals("\"fixture-v1\"", resumed.getString("ifRange"))
  }
  @Test fun pauseDuringRetryWaitKeepsCheckpointAndCanResume() {
    val transfer = start("drop")
    val end = SystemClock.elapsedRealtime() + 30000
    while (requireNotNull(downloads.store.row(transfer.id)).status != "retrying") {
      check(SystemClock.elapsedRealtime() < end) { "Worker did not enter retry backoff" }
      SystemClock.sleep(25)
    }
    assertNotNull(downloads.running[transfer.id])
    downloads.pause(transfer.id)
    val paused = requireNotNull(downloads.store.row(transfer.id))
    assertEquals("paused", paused.status); assertNull(downloads.running[transfer.id])
    assertTrue(paused.checkpoint.bytes > 0)
    assertEquals(1, json("/state/${transfer.session}").getJSONArray("requests").length())
    downloads.resume(transfer.id); complete(transfer)
    val requests = json("/state/${transfer.session}").getJSONArray("requests")
    assertEquals("bytes=${paused.checkpoint.bytes}-", requests.getJSONObject(1).getString("range"))
  }
  @Test fun androidConnectivityStopAutomaticallyRequeuesWithCheckpoint() {
    val transfer = start("slow"); val before = checkpoint(transfer.id)
    val work = requireNotNull(downloads.running[transfer.id])
    val command = "cmd jobscheduler stop -u 0 -n vyde-downloads -s ${JobParameters.STOP_REASON_CONSTRAINT_CONNECTIVITY} -i 1 ${context.packageName} ${710000 + transfer.id}"
    val result = ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(command)).bufferedReader().use { it.readText() }
    assertTrue("Android did not stop the job: $result", result.contains("Stopping"))
    assertTrue(work.done.await(10, TimeUnit.SECONDS)); assertTrue(work.osStopped)
    val stopped = requireNotNull(downloads.store.row(transfer.id))
    assertTrue(stopped.checkpoint.bytes >= before.checkpoint.bytes)
    assertTrue(stopped.status in listOf("waiting-network", "downloading", "completed"))
    complete(transfer, 180000)
    val resumed = json("/state/${transfer.session}").getJSONArray("requests").getJSONObject(1)
    assertTrue(resumed.getString("range").removePrefix("bytes=").removeSuffix("-").toLong() >= before.checkpoint.bytes)
    assertEquals("\"fixture-v1\"", resumed.getString("ifRange"))
  }
  @Test fun longRetryAfterAutomaticallyReschedulesWithoutEarlyRequest() {
    val transfer = start("retry-after")
    val end = SystemClock.elapsedRealtime() + 30000
    while (requireNotNull(downloads.store.row(transfer.id)).status != "retrying" || downloads.running[transfer.id] != null) {
      check(SystemClock.elapsedRealtime() < end) { "Long wait did not yield its worker" }
      SystemClock.sleep(25)
    }
    val delayed = requireNotNull(downloads.store.row(transfer.id))
    assertTrue(delayed.nextRetry - System.currentTimeMillis() > 30000)
    assertEquals(1, json("/state/${transfer.session}").getJSONArray("requests").length())
    complete(transfer, 180000)
    val requests = json("/state/${transfer.session}").getJSONArray("requests")
    assertEquals(2, requests.length())
    assertTrue("Retried before Retry-After", requests.getJSONObject(1).getDouble("at") - requests.getJSONObject(0).getDouble("at") >= 39.5)
  }
  @Test fun pausedLongRetryCannotBeResurrectedAfterDeadline() {
    val transfer = start("retry-after")
    val end = SystemClock.elapsedRealtime() + 30000
    while (requireNotNull(downloads.store.row(transfer.id)).status != "retrying" || downloads.running[transfer.id] != null) {
      check(SystemClock.elapsedRealtime() < end); SystemClock.sleep(25)
    }
    val row = requireNotNull(downloads.store.row(transfer.id))
    downloads.pause(transfer.id)
    assertFalse(downloads.requeue(transfer.id, row.run))
    val wait = (row.nextRetry - System.currentTimeMillis() + 2000).coerceAtLeast(0)
    SystemClock.sleep(wait)
    assertEquals("paused", requireNotNull(downloads.store.row(transfer.id)).status)
    assertNull(downloads.running[transfer.id])
    assertEquals(1, json("/state/${transfer.session}").getJSONArray("requests").length())
    assertFalse(downloads.store.output(row).exists())
  }
  @Test fun liveWorkerPauseResumeUsesDurableOffset() {
    val transfer = start("slow"); val paused = pause(transfer)
    downloads.resume(transfer.id); complete(transfer)
    val requests = json("/state/${transfer.session}").getJSONArray("requests")
    assertEquals("bytes=${paused.checkpoint.bytes}-", requests.getJSONObject(1).getString("range"))
    assertEquals("\"fixture-v1\"", requests.getJSONObject(1).getString("ifRange"))
  }
  @Test fun ignoredRangeRestartsWithoutAppendingFullBody() {
    val transfer = start("ignore"); pause(transfer); downloads.resume(transfer.id); complete(transfer)
    assertTrue(json("/state/${transfer.session}").getJSONArray("requests").getJSONObject(1).getString("range").startsWith("bytes="))
  }
  @Test fun changedEntityCannotMixOldAndNewBytes() {
    val transfer = start("change"); pause(transfer); downloads.resume(transfer.id); complete(transfer)
    val requests = json("/state/${transfer.session}").getJSONArray("requests")
    assertTrue(requests.length() >= 3); assertFalse(requests.getJSONObject(1).isNull("range"))
    assertTrue(requests.getJSONObject(2).isNull("range"))
  }
  @Test fun completedNotificationRemainsWithoutOngoingProgressOrPause() {
    val transfer = start("slow"); complete(transfer)
    val manager = context.getSystemService(NotificationManager::class.java)
    fun current() = manager.activeNotifications.firstOrNull { it.id == 900000 + transfer.id }?.notification
    val shownBy = SystemClock.elapsedRealtime() + 5000
    while (current()?.extras?.getCharSequence(Notification.EXTRA_TEXT)?.toString() != "Ready offline") {
      check(SystemClock.elapsedRealtime() < shownBy) { "No completed notification" }; SystemClock.sleep(25)
    }
    SystemClock.sleep(1000) // Verify it survives the asynchronous job-end policy.
    val notification = requireNotNull(current())
    assertEquals("Ready offline", notification.extras.getCharSequence(Notification.EXTRA_TEXT).toString())
    assertEquals(0, notification.flags and Notification.FLAG_ONGOING_EVENT)
    assertTrue(notification.actions.isNullOrEmpty())
  }
  @Test fun notificationPauseActionStopsWorkerAndDismissesProgress() {
    val transfer = start("slow"); checkpoint(transfer.id)
    val manager = context.getSystemService(NotificationManager::class.java)
    fun current() = manager.activeNotifications.firstOrNull { it.id == 900000 + transfer.id }?.notification
    val shownBy = SystemClock.elapsedRealtime() + 5000
    while (current()?.actions?.any { it.title.toString() == "Pause" } != true) {
      check(SystemClock.elapsedRealtime() < shownBy) { "No posted Pause action" }; SystemClock.sleep(25)
    }
    val notification = requireNotNull(current())
    assertTrue(notification.flags and Notification.FLAG_ONGOING_EVENT != 0)
    requireNotNull(notification.actions?.firstOrNull { it.title.toString() == "Pause" }).actionIntent.send()
    val stoppedBy = SystemClock.elapsedRealtime() + 10000
    while (requireNotNull(downloads.store.row(transfer.id)).status != "paused" || downloads.running[transfer.id] != null || current() != null) {
      check(SystemClock.elapsedRealtime() < stoppedBy) { "Pause action left active work or a stale notification" }; SystemClock.sleep(25)
    }
    val row = requireNotNull(downloads.store.row(transfer.id))
    assertTrue(row.checkpoint.bytes > 0); assertFalse(downloads.store.output(row).exists())
    assertEquals(1, json("/state/${transfer.session}").getJSONArray("requests").length())
  }
  @Test fun removeStopsLiveWorkerAndDeletesOwnedFiles() {
    val transfer = start("slow"); val row = checkpoint(transfer.id)
    downloads.remove(row.name)
    assertNull(downloads.store.row(row.id)); assertNull(downloads.running[row.id])
    assertFalse(downloads.store.part(row).exists()); assertFalse(downloads.store.processed(row).exists()); assertFalse(downloads.store.output(row).exists())
    assertFalse(downloads.list().any { it["id"] == row.id })
  }
}
