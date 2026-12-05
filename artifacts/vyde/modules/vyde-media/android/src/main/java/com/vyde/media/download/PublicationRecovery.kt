package com.vyde.media.download

import java.io.File

/** Validation failure belongs to one job; journal failures must still propagate. */
internal object PublicationRecovery {
  enum class Result { MISSING, STALE, COMPLETED, FAILED }
  fun eligible(status: String, outputSize: Long): Boolean = outputSize > 0 &&
    status in setOf("publishing", "queued", "waiting-network", "retrying", "downloading", "processing")

  fun recover(file: File, expectedSize: Long, owns: () -> Boolean, validate: (File) -> Unit,
              complete: () -> Unit, fail: () -> Unit): Result {
    if (!owns()) return Result.STALE
    if (!file.exists()) return Result.MISSING
    val valid = try {
      require(file.isFile && expectedSize > 0 && file.length() == expectedSize)
      validate(file)
      true
    } catch (_: Exception) { false }
    if (!owns()) return Result.STALE
    // Keep journal writes outside the validation catch: storage errors are not bad media.
    return if (valid) { complete(); Result.COMPLETED } else { fail(); Result.FAILED }
  }
}
