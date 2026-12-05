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
    AsyncFunction("enqueueDownload") Coroutine { data: Map<String, Any?>, epoch: Double -> withContext(Dispatchers.IO) { downloads().enqueue(data, epoch.toLong()) } }
    AsyncFunction("getDownloadEpoch") Coroutine { -> withContext(Dispatchers.IO) { downloads().epoch().toDouble() } }
    AsyncFunction("clearDownloadJobs") Coroutine { -> withContext(Dispatchers.IO) { downloads().clearAll() } }
    AsyncFunction("listDownloadJobs") Coroutine { -> withContext(Dispatchers.IO) { downloads().list() } }
    AsyncFunction("pauseDownloadJob") Coroutine { id: Int -> withContext(Dispatchers.IO) { downloads().pause(id) } }
    AsyncFunction("resumeDownloadJob") Coroutine { id: Int -> withContext(Dispatchers.IO) { downloads().resume(id) } }
    AsyncFunction("replaceDownloadSource") Coroutine { id: Int, data: Map<String, Any?> -> withContext(Dispatchers.IO) { downloads().replaceSource(id, data) } }
    AsyncFunction("removeDownloadJob") Coroutine { name: String -> withContext(Dispatchers.IO) { downloads().remove(name) } }

    AsyncFunction("resolveDiagnostic") Coroutine { videoId: String -> diagnosticBackend().resolve(videoId) }
    AsyncFunction("playDiagnostic") { planId: String, option: Int, subtitle: Int -> diagnosticBackend().play(planId, option, subtitle) }
    AsyncFunction("cancelDiagnostic") { diagnostic?.cancel() }
    OnDestroy { diagnostic?.close() }

    AsyncFunction("extractAudio") Coroutine { inputUri: String, outputUri: String ->
      withContext(Dispatchers.IO) { PlatformAudioProcessor.extractAudio(privateFile(inputUri), privateFile(outputUri)) }
    }
  }

  private fun downloads() = com.vyde.media.download.NativeDownloads.get(requireNotNull(appContext.reactContext).applicationContext)

  private fun privateFile(value: String): File {
    val uri = Uri.parse(value)
    require(uri.scheme == "file" && uri.authority.isNullOrEmpty()) { "A private local media file is required." }
    val file = File(requireNotNull(uri.path)).canonicalFile
    val context = requireNotNull(appContext.reactContext) { "Application context is unavailable." }
    val roots = listOf(context.filesDir.canonicalFile, context.cacheDir.canonicalFile)
    require(roots.any { file.path.startsWith(it.path + File.separator) }) { "Media must remain in app-private storage." }
    return file
  }

}
