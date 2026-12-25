package io.github.espitman.andoweb

internal class PollSchedule {
    private var next = 0L
    private var failures = 0
    fun delay(now: Long) = (next - now).coerceAtLeast(0L)

    fun started(now: Long) {
        next = now + 120_000L
    }

    fun finished(now: Long, success: Boolean) {
        if (success) {
            failures = 0
        } else {
            when (++failures) {
                1 -> next = now + 5_000L
                2 -> next = now + 20_000L
            }
        }
    }
}
