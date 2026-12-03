package com.vyde.media

interface EngineDiagnosticBackend {
  suspend fun resolve(videoId: String): Map<String, Any?>
  fun play(planId: String, option: Int, subtitle: Int)
  fun close()
  fun cancel()
}
