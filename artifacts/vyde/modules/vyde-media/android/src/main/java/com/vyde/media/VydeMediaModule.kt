package com.vyde.media

import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.nio.ByteBuffer

/** Platform AAC demux only: no transcoding, FFmpeg, extractor or GPL dependency. */
class VydeMediaModule : Module() {
  private var diagnostic: EngineDiagnosticBackend? = null
  @Synchronized private fun diagnosticBackend(): EngineDiagnosticBackend {
    diagnostic?.let { return it }
    val context = requireNotNull(appContext.reactContext).applicationContext
    val type = try { Class.forName("com.vyde.media.engine.DiagnosticBackend") }
      catch (_: ClassNotFoundException) { throw IllegalStateException("Install the separate Vyde Engine Diagnostic APK.") }
    return (type.getConstructor(android.content.Context::class.java).newInstance(context) as EngineDiagnosticBackend).also { diagnostic = it }
  }

  override fun definition() = ModuleDefinition {
    Name("VydeMedia")
    AsyncFunction("resolveDiagnostic") Coroutine { videoId: String -> diagnosticBackend().resolve(videoId) }
    AsyncFunction("playDiagnostic") { planId: String, option: Int, subtitle: Int -> diagnosticBackend().play(planId, option, subtitle) }
    AsyncFunction("cancelDiagnostic") { diagnostic?.cancel() }
    OnDestroy { diagnostic?.close() }

    AsyncFunction("extractAudio") Coroutine { inputUri: String, outputUri: String ->
      withContext(Dispatchers.IO) { extractAudio(privateFile(inputUri), privateFile(outputUri)) }
    }
  }

  private fun privateFile(value: String): File {
    val uri = Uri.parse(value)
    require(uri.scheme == "file" && uri.authority.isNullOrEmpty()) { "A private local media file is required." }
    val file = File(requireNotNull(uri.path)).canonicalFile
    val context = requireNotNull(appContext.reactContext) { "Application context is unavailable." }
    val roots = listOf(context.filesDir.canonicalFile, context.cacheDir.canonicalFile)
    require(roots.any { file.path.startsWith(it.path + File.separator) }) { "Media must remain in app-private storage." }
    return file
  }

  private fun extractAudio(input: File, output: File): Map<String, Any> {
    require(input != output && input.isFile && !output.exists()) { "Invalid audio processing files." }
    val extractor = MediaExtractor()
    var muxer: MediaMuxer? = null
    try {
      extractor.setDataSource(input.path)
      val index = (0 until extractor.trackCount).firstOrNull {
        extractor.getTrackFormat(it).getString(MediaFormat.KEY_MIME) == "audio/mp4a-latm"
      } ?: error("The downloaded video has no compatible AAC audio track.")
      val format = extractor.getTrackFormat(index)
      extractor.selectTrack(index)
      val writer = MediaMuxer(output.path, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
      muxer = writer
      val outputTrack = writer.addTrack(format)
      writer.start()
      val requested = if (format.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) format.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE) else 1024 * 1024
      require(requested <= 8 * 1024 * 1024) { "Audio sample buffer exceeds the processing limit." }
      val buffer = ByteBuffer.allocateDirect(maxOf(requested, 1024 * 1024))
      val info = MediaCodec.BufferInfo()
      var samples = 0L
      var firstTimestamp = -1L
      var lastTimestamp = -1L
      while (true) {
        buffer.clear()
        val size = extractor.readSampleData(buffer, 0)
        if (size < 0) break
        require(size <= buffer.capacity()) { "Audio sample exceeds its buffer." }
        val timestamp = extractor.sampleTime
        require(timestamp >= 0 && (lastTimestamp < 0 || timestamp >= lastTimestamp)) { "Invalid audio timestamps." }
        if (firstTimestamp < 0) firstTimestamp = timestamp
        // Extractor's encrypted/partial flags are not MediaCodec buffer flags.
        require((extractor.sampleFlags and MediaExtractor.SAMPLE_FLAG_ENCRYPTED) == 0) { "Encrypted audio is unsupported." }
        info.set(0, size, timestamp - firstTimestamp, 0)
        writer.writeSampleData(outputTrack, buffer, info)
        lastTimestamp = timestamp
        samples++
        if (!extractor.advance()) break
      }
      require(samples > 0 && lastTimestamp > firstTimestamp) { "Downloaded audio is empty or incomplete." }
      writer.stop()
      writer.release()
      muxer = null
      val check = MediaExtractor()
      try {
        check.setDataSource(output.path)
        require(check.trackCount == 1 && check.getTrackFormat(0).getString(MediaFormat.KEY_MIME) == "audio/mp4a-latm") { "Processed audio failed track validation." }
      } finally { check.release() }
      require(output.length() > 0) { "Processed audio is empty." }
      return mapOf("sizeBytes" to output.length(), "mimeType" to "audio/mp4")
    } catch (error: Exception) {
      output.delete()
      throw error
    } finally {
      try { muxer?.let { runCatching { it.release() } } } finally { extractor.release() }
    }
  }
}
