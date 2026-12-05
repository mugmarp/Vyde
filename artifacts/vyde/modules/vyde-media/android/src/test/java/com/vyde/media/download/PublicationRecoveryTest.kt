package com.vyde.media.download

import org.junit.Assert.*
import org.junit.Test
import java.io.File

class PublicationRecoveryTest {
  private fun output() = File.createTempFile("vyde-publication", ".mp4").apply { writeText("media") }

  @Test fun rescheduledPublicationKeepsRecoveryButPausedAndDeletedJobsDoNot() {
    for (status in listOf("publishing", "queued", "waiting-network", "retrying")) assertTrue(PublicationRecovery.eligible(status, 5))
    for (status in listOf("paused", "cancelled", "completed", "failed", "needs-source")) assertFalse(PublicationRecovery.eligible(status, 5))
    assertFalse(PublicationRecovery.eligible("queued", 0))
  }

  @Test fun invalidRecoveredOutputDoesNotBlockAnotherCompletion() {
    val bad = output(); val good = output()
    val states = mutableListOf<String>()
    try {
      assertEquals(PublicationRecovery.Result.FAILED, PublicationRecovery.recover(bad, 5, { true },
        { throw IllegalArgumentException("invalid container") }, { states.add("bad-completed") }, { states.add("bad-failed") }))
      assertEquals(PublicationRecovery.Result.COMPLETED, PublicationRecovery.recover(good, 5, { true },
        {}, { states.add("good-completed") }, { states.add("good-failed") }))
      assertEquals(listOf("bad-failed", "good-completed"), states)
    } finally { bad.delete(); good.delete() }
  }
  @Test fun changedSizeCannotBePublishedAsRecoveredMedia() {
    val file = output(); var failed = false
    try {
      PublicationRecovery.recover(file, 8, { true }, { fail("must check size before validation") },
        { fail("must not publish changed output") }, { failed = true })
      assertTrue(failed)
    } finally { file.delete() }
  }
  @Test fun lostOwnershipDuringValidationCannotOverridePauseOrDeletion() {
    val file = output(); var owns = true
    try {
      assertEquals(PublicationRecovery.Result.STALE, PublicationRecovery.recover(file, 5, { owns },
        { owns = false; throw IllegalArgumentException("late failure") },
        { fail("late completion") }, { fail("late failure") }))
    } finally { file.delete() }
  }
  @Test fun missingOutputLeavesTransferRecoveryAvailable() {
    val file = output(); file.delete()
    assertEquals(PublicationRecovery.Result.MISSING, PublicationRecovery.recover(file, 5, { true },
      { fail("no file") }, { fail("no file") }, { fail("no file") }))
  }
  @Test fun journalFailuresAreNotMisreportedAsInvalidMedia() {
    val file = output()
    try {
      assertThrows(IllegalStateException::class.java) {
        PublicationRecovery.recover(file, 5, { true }, {}, { error("database unavailable") }, { fail("incorrect failure classification") })
      }
    } finally { file.delete() }
  }
}
