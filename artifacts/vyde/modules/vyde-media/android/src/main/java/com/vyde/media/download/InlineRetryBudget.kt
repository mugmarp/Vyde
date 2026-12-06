package com.vyde.media.download

/** Keep brief transient retries in the owned job; yield long waits back to Android. */
internal class InlineRetryBudget(private val maxWaitMs: Long = 30000, private val maxRetries: Int = 2) {
  private var spentMs = 0L
  private var retries = 0
  fun take(delayMs: Long): Boolean {
    val delay = delayMs.coerceAtLeast(0)
    if (retries >= maxRetries || delay > maxWaitMs - spentMs) return false
    spentMs += delay; retries++
    return true
  }
}
