package io.github.espitman.andoweb

import org.junit.Assert.assertEquals
import org.junit.Test

class PollScheduleTest {
    @Test fun startupAndResume() {
        val s = PollSchedule()
        assertEquals(0L, s.delay(1000))
        s.started(1000)
        s.finished(6000, true)
        assertEquals(115000L, s.delay(6000))
        assertEquals(0L, s.delay(121000))
        assertEquals(0L, s.delay(900000))
    }

    @Test fun transientErrorsBackOffThenReset() {
        val s = PollSchedule()
        var now = 0L
        for (retry in listOf(5000L, 20000L, 119000L)) {
            s.started(now)
            now += 1000
            s.finished(now, false)
            assertEquals(retry, s.delay(now))
            now += retry
        }
        s.started(now)
        s.finished(now, true)
        assertEquals(120000L, s.delay(now))
        now += 120000
        s.started(now)
        s.finished(now, false)
        assertEquals(5000L, s.delay(now))
    }
}
