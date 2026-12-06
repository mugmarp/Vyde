package com.vyde.media.download

import android.content.ContentValues
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** Runs in a disposable library test APK, never in the user's application. */
@RunWith(AndroidJUnit4::class)
class DownloadIntegrationTest {
  private val context get() = InstrumentationRegistry.getInstrumentation().targetContext
  private lateinit var downloads: NativeDownloads
  private val store get() = downloads.store
  @Before fun setup() {
    check(context.packageName == "com.vyde.media.test") { "Refusing to clear a non-test application" }
    downloads = NativeDownloads.get(context)
    downloads.clearAll()
  }
  @After fun cleanup() { if (::downloads.isInitialized) downloads.clearAll() }
  private fun metadata(name: String) = JSONObject().apply {
    put("videoId", "abcdefghijk"); put("fileName", name); put("uri", "https://example.com/signed-media")
    put("headers", JSONObject().put("X-Test", "private"))
    put("catalogue", JSONObject().put("title", "Fixture").put("format", "audio"))
  }
  private fun insert(name: String) = store.insert(name, metadata(name))
  // PCM WAV tests Android's actual extractor, not YouTube/M4A compatibility.
  private fun wav(file: File) {
    val dataSize = 16000
    val bytes = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN)
    bytes.put("RIFF".toByteArray()).putInt(36 + dataSize).put("WAVEfmt ".toByteArray())
    bytes.putInt(16).putShort(1.toShort()).putShort(1.toShort()).putInt(8000).putInt(16000)
    bytes.putShort(2.toShort()).putShort(16.toShort()).put("data".toByteArray()).putInt(dataSize)
    while (bytes.hasRemaining()) bytes.putShort(0.toShort())
    file.writeBytes(bytes.array())
  }
  private fun publication(name: String, valid: Boolean): DownloadRow {
    val row = insert(name); val output = store.output(row)
    if (valid) wav(output) else output.writeText("invalid-media")
    store.update(row.id, ContentValues().apply { put("status", "publishing"); put("outputSize", output.length()) })
    return requireNotNull(store.row(row.id))
  }
  @Test fun checkpointAndCatalogueSurviveDatabaseReopen() {
    val row = insert("roundtrip.wav"); val running = store.begin(row.id)
    store.part(row).writeBytes(ByteArray(10))
    store.checkpoint(row.id, running.run, TransferCheckpoint(10, 20, "\"entity\""))
    store.close()
    val reopened = DownloadStore(context)
    try {
      val restored = requireNotNull(reopened.row(row.id))
      assertEquals(10L, restored.checkpoint.bytes); assertEquals("\"entity\"", restored.checkpoint.etag)
      assertEquals("Fixture", restored.data.getJSONObject("catalogue").getString("title"))
      assertFalse(reopened.snapshot(restored).containsKey("uri"))
    } finally { reopened.close() }
  }
  @Test fun newerGenerationRejectsOldCheckpoint() {
    val row = insert("generation.wav"); val old = store.begin(row.id); val current = store.begin(row.id)
    assertThrows(TransferStopped::class.java) { store.checkpoint(row.id, old.run, TransferCheckpoint(9, 20)) }
    store.checkpoint(row.id, current.run, TransferCheckpoint(4, 20))
    assertEquals(4L, store.row(row.id)!!.checkpoint.bytes)
  }
  @Test fun deletedRowCannotBeRecreatedByLateCheckpoint() {
    val row = insert("deleted.wav"); val current = store.begin(row.id); store.remove(row.id)
    assertThrows(TransferStopped::class.java) { store.checkpoint(row.id, current.run, TransferCheckpoint(10, 20)) }
    assertNull(store.row(row.id))
  }
  @Test fun resetPersistsEpochAndRejectsLateEnqueue() {
    val epoch = downloads.epoch(); insert("reset.wav"); downloads.clearAll()
    store.close(); assertTrue(downloads.epoch() > epoch)
    val data = mapOf<String, Any?>("videoId" to "abcdefghijk", "fileName" to "late.wav", "uri" to "https://example.com/media")
    assertThrows(IllegalStateException::class.java) { downloads.enqueue(data, epoch) }
    assertTrue(store.rows().isEmpty())
  }
  @Test fun invalidPublicationDoesNotHideHealthyAndroidMedia() {
    val bad = publication("bad.wav", false); val good = publication("good.wav", true)
    val rows = downloads.list()
    assertEquals("failed", rows.first { it["id"] == bad.id }["status"])
    assertEquals("completed", rows.first { it["id"] == good.id }["status"])
    assertFalse(store.row(good.id)!!.data.has("uri")); assertFalse(store.row(good.id)!!.data.has("headers"))
  }
  @Test fun queuedPublicationRecoversWithoutStartingNetworkTransfer() {
    val row = publication("rescheduled.wav", true); store.state(row.id, "queued")
    assertTrue(downloads.recoverPublication(row.id)); assertEquals("completed", store.row(row.id)!!.status)
    assertTrue(store.output(row).isFile)
  }
  @Test fun pauseInvalidatesClaimedPublicationOwnership() {
    val row = publication("paused.wav", true); val claim = store.claimPublication(row.id)
    downloads.pause(row.id)
    assertFalse(store.owns(row.id, claim.run)); assertFalse(downloads.recoverPublication(row.id))
    assertEquals("paused", store.row(row.id)!!.status)
  }
  @Test fun resetRemovesOwnedFinalAndIntermediateFiles() {
    val row = publication("cleanup.wav", true)
    store.part(row).writeBytes(ByteArray(8)); store.processed(row).writeBytes(ByteArray(4))
    downloads.clearAll()
    assertTrue(store.rows().isEmpty()); assertFalse(store.output(row).exists())
    assertFalse(store.part(row).exists()); assertFalse(store.processed(row).exists())
  }
}
