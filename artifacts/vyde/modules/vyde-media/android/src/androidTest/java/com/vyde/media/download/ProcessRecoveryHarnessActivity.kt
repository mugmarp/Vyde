package com.vyde.media.download

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.view.View
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.UUID

/** CI-only host-controlled harness. The host kills this process between commands. */
class ProcessRecoveryHarnessActivity : Activity() {
  private val client = OkHttpClient()
  private val base = "https://10.0.2.2:9443"
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    check(packageName == "com.vyde.media.test")
    val command = intent.getStringExtra("command")
    val view = View(this); setContentView(view)
    var launched = false
    view.viewTreeObserver.addOnDrawListener {
      if (!launched) {
        launched = true
        view.post { Thread { execute(command) }.start() }
      }
    }
  }
  private fun json(path: String): JSONObject = client.newCall(Request.Builder().url(base + path).build()).execute().use {
    check(it.isSuccessful); JSONObject(requireNotNull(it.body).string())
  }
  private fun write(value: JSONObject) {
    val temp = File(filesDir, "process-recovery.tmp")
    temp.writeText(value.toString())
    check(temp.renameTo(File(filesDir, "process-recovery.json")))
  }
  private fun execute(command: String?) {
    try {
      val downloads = NativeDownloads.get(this)
      val identityFile = File(filesDir, "process-recovery-identity.json")
      val identity: JSONObject
      if (command in listOf("start", "long-retry", "stop-requeue", "notification-denied")) {
        check(!identityFile.exists()) { "Start command must not reset a recreated process" }
        downloads.clearAll()
        val info = json("/info"); val session = UUID.randomUUID().toString()
        val mode = when (command) { "long-retry" -> "retry-after"; "notification-denied" -> "notification"; else -> "slow" }
        val result = downloads.enqueue(mapOf<String, Any?>(
          "videoId" to "abcdefghijk", "fileName" to "process-$session.wav",
          "uri" to "$base/media/$mode/$session", "expectedBytes" to info.getLong("size"),
          "expectedMimeType" to "audio/wav", "catalogue" to mapOf("format" to "audio", "title" to "Process recovery fixture")
        ), downloads.epoch())
        identity = JSONObject().put("id", (result["id"] as Number).toInt()).put("session", session)
          .put("expectedSha256", info.getString("shaV1")).put("initialPid", Process.myPid())
        identityFile.writeText(identity.toString())
      } else {
        check(command == "recover")
        identity = JSONObject(identityFile.readText())
        check(identity.getInt("initialPid") != Process.myPid()) { "Process was not recreated" }
        val row = requireNotNull(downloads.store.row(identity.getInt("id")))
        identity.put("reopenedBytes", row.checkpoint.bytes)
        if (row.status != "completed") {
          // Explicit foreground recovery, not a claim of automatic OS restart.
          downloads.pause(row.id); downloads.resume(row.id)
        }
      }
      val end = SystemClock.elapsedRealtime() + 180000
      while (SystemClock.elapsedRealtime() < end) {
        val row = requireNotNull(downloads.store.row(identity.getInt("id")))
        val snapshot = JSONObject(identity.toString()).put("pid", Process.myPid()).put("status", row.status)
          .put("bytes", row.checkpoint.bytes).put("total", row.checkpoint.total)
          .put("running", downloads.running[row.id] != null).put("nextRetry", row.nextRetry)
          .put("notificationsEnabled", getSystemService(NotificationManager::class.java).areNotificationsEnabled())
          .put("notificationPermissionGranted", checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)
        check(row.status !in listOf("failed", "needs-source", "cancelled", "paused")) { "Recovery stopped: ${row.status}: ${row.error}" }
        if (command != "start" && row.status == "completed" && downloads.running[row.id] == null) {
          val output = downloads.store.output(row)
          val hash = output.inputStream().use { input ->
            val digest = MessageDigest.getInstance("SHA-256"); val buffer = ByteArray(65536)
            while (true) { val size = input.read(buffer); if (size < 0) break; digest.update(buffer, 0, size) }
            digest.digest().joinToString("") { "%02x".format(it) }
          }
          check(hash == identity.getString("expectedSha256")) { "Recovered output differs" }
          MediaValidation.check(output, true)
          check(!downloads.store.part(row).exists())
          snapshot.put("sha256", hash).put("mediaValidated", true).put("partRemoved", true)
            .put("requests", json("/state/${identity.getString("session")}").getJSONArray("requests"))
          write(snapshot); return
        }
        write(snapshot); SystemClock.sleep(50)
      }
      error("Process recovery timed out")
    } catch (error: Exception) {
      write(JSONObject().put("status", "error").put("error", error.toString()).put("pid", Process.myPid()))
    } finally { client.connectionPool.evictAll(); client.dispatcher.executorService.shutdown() }
  }
}
