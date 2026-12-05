package com.vyde.media.download

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONObject
import java.io.File
import java.util.UUID

internal data class DownloadRow(val id: Int, val name: String, val data: JSONObject, val status: String,
  val checkpoint: TransferCheckpoint, val run: String?, val failures: Int, val nextRetry: Long,
  val error: String?, val outputSize: Long)

internal class DownloadStore(context: Context) : SQLiteOpenHelper(context, "vyde_download_jobs.db", null, 1) {
  val root = File(context.filesDir, "vyde-downloads").apply { check(isDirectory || mkdirs()) }
  init { setWriteAheadLoggingEnabled(true) }
  override fun onConfigure(db: SQLiteDatabase) { db.execSQL("PRAGMA synchronous=FULL") }
  override fun onCreate(db: SQLiteDatabase) { db.execSQL("CREATE TABLE control(epoch INTEGER NOT NULL)"); db.execSQL("INSERT INTO control VALUES(0)"); db.execSQL("""CREATE TABLE jobs(
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, data TEXT NOT NULL,
    status TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT -1,
    etag TEXT, modified TEXT, run TEXT, failures INTEGER NOT NULL DEFAULT 0, nextRetry INTEGER NOT NULL DEFAULT 0,
    error TEXT, outputSize INTEGER NOT NULL DEFAULT 0)""") }
  override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) { error("Unsupported job database migration") }
  @Synchronized fun epoch(): Long = readableDatabase.rawQuery("SELECT epoch FROM control", null).use { it.moveToFirst(); it.getLong(0) }
  @Synchronized fun advanceEpoch() { writableDatabase.execSQL("UPDATE control SET epoch=epoch+1") }
  @Synchronized private fun query(selection: String? = null, args: Array<String>? = null): List<DownloadRow> {
    val result = mutableListOf<DownloadRow>()
    readableDatabase.query("jobs", null, selection, args, null, null, "id").use { c ->
      while (c.moveToNext()) {
        fun text(key: String) = c.getString(c.getColumnIndexOrThrow(key))
        fun number(key: String) = c.getLong(c.getColumnIndexOrThrow(key))
        result.add(DownloadRow(number("id").toInt(), text("name"), JSONObject(text("data")), text("status"),
          TransferCheckpoint(number("bytes"), number("total"), text("etag"), text("modified")), text("run"), number("failures").toInt(),
          number("nextRetry"), text("error"), number("outputSize")))
      }
    }
    return result
  }
  fun rows() = query()
  fun row(id: Int) = query("id=?", arrayOf(id.toString())).firstOrNull()
  fun byName(name: String) = query("name=?", arrayOf(name)).firstOrNull()
  @Synchronized fun insert(name: String, data: JSONObject): DownloadRow {
    val values = ContentValues().apply { put("name", name); put("data", data.toString()); put("status", "queued") }
    val id = writableDatabase.insertOrThrow("jobs", null, values)
    check(id < Int.MAX_VALUE - 1000000) { "Job identifier limit reached." }
    return requireNotNull(row(id.toInt()))
  }
  @Synchronized fun update(id: Int, values: ContentValues) { writableDatabase.update("jobs", values, "id=?", arrayOf(id.toString())) }
  fun state(id: Int, status: String, message: String? = null) = update(id, ContentValues().apply { put("status", status); put("error", message) })
  @Synchronized fun begin(id: Int): DownloadRow {
    update(id, ContentValues().apply { put("status", "downloading"); put("run", UUID.randomUUID().toString()); putNull("error") })
    return requireNotNull(row(id))
  }
  @Synchronized fun claimPublication(id: Int): DownloadRow {
    val current = requireNotNull(row(id))
    check(PublicationRecovery.eligible(current.status, current.outputSize)) { "Publication is no longer recoverable." }
    update(id, ContentValues().apply { put("status", "publishing"); put("run", UUID.randomUUID().toString()) })
    return requireNotNull(row(id))
  }
  @Synchronized fun owns(id: Int, run: String?): Boolean {
    if (run == null) return false
    return readableDatabase.rawQuery("SELECT 1 FROM jobs WHERE id=? AND run=? AND status IN ('downloading','processing','publishing')", arrayOf(id.toString(), run)).use { it.moveToFirst() }
  }
  @Synchronized fun checkpoint(id: Int, run: String?, state: TransferCheckpoint) {
    if (!owns(id, run)) throw TransferStopped()
    update(id, ContentValues().apply { put("bytes", state.bytes); put("total", state.total); put("etag", state.etag); put("modified", state.modified) })
  }
  @Synchronized fun complete(id: Int) {
    val row = requireNotNull(row(id))
    val data = JSONObject(row.data.toString()).apply { remove("uri"); remove("headers") }
    update(id, ContentValues().apply { put("status", "completed"); put("data", data.toString()); putNull("error"); putNull("run") })
  }
  @Synchronized fun remove(id: Int) { writableDatabase.delete("jobs", "id=?", arrayOf(id.toString())) }
  fun part(row: DownloadRow) = File(root, ".job-${row.id}.part")
  fun processed(row: DownloadRow) = File(root, ".job-${row.id}.processed.part")
  fun output(row: DownloadRow) = File(root, "job-${row.id}-${row.name}")
  fun snapshot(row: DownloadRow): Map<String, Any?> {
    val meta = row.data.optJSONObject("catalogue") ?: JSONObject()
    val result = mutableMapOf<String, Any?>("id" to row.id, "fileName" to row.name, "videoId" to row.data.getString("videoId"),
      "status" to row.status, "bytes" to row.checkpoint.bytes, "total" to row.checkpoint.total, "error" to row.error, "nextRetryAt" to row.nextRetry,
      "processing" to (row.data.optString("processing") == "extract-audio"),
      "progress" to if (row.status == "completed") 1.0 else if (row.checkpoint.total > 0) (row.checkpoint.bytes.toDouble() / row.checkpoint.total).coerceIn(0.0, 0.99) else 0.0)
    for (key in listOf("title", "channel", "thumbnail", "duration", "format", "mimeType", "downloadedAt")) {
      result[key] = if (meta.has(key) && !meta.isNull(key)) meta.get(key) else null
    }
    if (row.status == "completed") { result["uri"] = android.net.Uri.fromFile(output(row)).toString(); result["sizeBytes"] = row.outputSize }
    return result
  }
}
