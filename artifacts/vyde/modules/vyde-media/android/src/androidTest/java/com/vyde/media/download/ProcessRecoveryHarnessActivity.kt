package com.vyde.media.download

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Bundle
import android.os.Process
import android.os.SystemClock
import android.view.View
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.security.MessageDigest
import java.util.UUID

/** CI-only host-controlled harness. The host kills this process between commands. */
class ProcessRecoveryHarnessActivity : Activity() {
  private val client = OkHttpClient()
  private val base = "https://10.0.2.2:9443"
  private val networkEvents = mutableListOf<JSONObject>()
  private var networkCallback: ConnectivityManager.NetworkCallback? = null
  private fun connectivity() = getSystemService(ConnectivityManager::class.java)
  private fun networkState(): JSONObject {
    val manager = connectivity()
    val networks = JSONArray()
    manager.allNetworks.forEach { network ->
      val caps = manager.getNetworkCapabilities(network)
      networks.put(JSONObject().put("id", network.toString())
        .put("interface", manager.getLinkProperties(network)?.interfaceName ?: JSONObject.NULL)
        .put("internet", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true)
        .put("validated", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
        .put("ethernet", caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true)
        .put("wifi", caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true)
        .put("cellular", caps?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true))
    }
    return JSONObject().put("default", manager.activeNetwork?.toString() ?: JSONObject.NULL)
      .put("networks", networks).put("elapsedMs", SystemClock.elapsedRealtime())
      .put("events", synchronized(networkEvents) { JSONArray(networkEvents.map { JSONObject(it.toString()) }) })
  }
  override fun onDestroy() {
    networkCallback?.let { connectivity().unregisterNetworkCallback(it) }
    super.onDestroy()
  }
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    check(packageName == "com.vyde.media.test")
    val command = intent.getStringExtra("command")
    if (command == "network-loss") {
      networkCallback = object : ConnectivityManager.NetworkCallback() {
        private fun record(kind: String, network: Network) {
          synchronized(networkEvents) { networkEvents.add(JSONObject().put("kind", kind).put("network", network.toString()).put("elapsedMs", SystemClock.elapsedRealtime())) }
        }
        override fun onAvailable(network: Network) = record("available", network)
        override fun onLost(network: Network) = record("lost", network)
      }.also { connectivity().registerDefaultNetworkCallback(it) }
    }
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
      if (command in listOf("start", "long-retry", "stop-requeue", "notification-denied", "network-loss", "screen-off")) {
        check(!identityFile.exists()) { "Start command must not reset a recreated process" }
        downloads.clearAll()
        val info = json("/info"); val session = UUID.randomUUID().toString()
        val mode = when (command) { "long-retry" -> "retry-after"; "notification-denied" -> "notification"; "network-loss" -> "network"; "screen-off" -> "screen-off"; else -> "slow" }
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
        if (command == "network-loss") snapshot.put("connectivity", networkState()).put("outputExists", downloads.store.output(row).exists())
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
          if (command == "network-loss") {
            val observedBy = SystemClock.elapsedRealtime() + 5000
            while (true) {
              val availableAfterLoss = synchronized(networkEvents) {
                val lostAt = networkEvents.filter { it.getString("kind") == "lost" }.maxOfOrNull { it.getLong("elapsedMs") } ?: -1
                networkEvents.any { it.getString("kind") == "available" && it.getLong("elapsedMs") > lostAt }
              }
              if (availableAfterLoss) break
              check(SystemClock.elapsedRealtime() < observedBy) { "No restored default-network callback" }
              SystemClock.sleep(25)
            }
            snapshot.put("connectivity", networkState())
          }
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
