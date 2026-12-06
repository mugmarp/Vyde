package com.vyde.media.download

import org.junit.Assert.*
import org.junit.Test

class InlineRetryBudgetTest {
  @Test fun briefExponentialWaitsFitOneOwnedJob() {
    val budget = InlineRetryBudget()
    assertTrue(budget.take(10000)); assertTrue(budget.take(20000)); assertFalse(budget.take(10000))
  }
  @Test fun retryAfterLongerThanBudgetYieldsToAndroid() {
    assertFalse(InlineRetryBudget().take(120000))
  }
  @Test fun elapsedDeadlinesStillConsumeAttemptBudget() {
    val budget = InlineRetryBudget()
    assertTrue(budget.take(0)); assertTrue(budget.take(-100)); assertFalse(budget.take(0))
  }
  @Test fun rejectedDelayDoesNotSpendAvailableBudget() {
    val budget = InlineRetryBudget()
    assertFalse(budget.take(Long.MAX_VALUE)); assertTrue(budget.take(10000))
  }
  @Test fun cumulativeWaitCannotExceedThirtySeconds() {
    val budget = InlineRetryBudget()
    assertTrue(budget.take(20000)); assertFalse(budget.take(11000)); assertTrue(budget.take(10000))
  }
}
