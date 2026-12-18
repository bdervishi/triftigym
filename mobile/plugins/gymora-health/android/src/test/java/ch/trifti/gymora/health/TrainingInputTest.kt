package ch.trifti.gymora.health

import java.time.Instant
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TrainingInputTest {
    private fun json(start: String = "2026-12-17T17:00:00.000Z", end: String = "2026-12-17T18:05:00.000Z", externalId: String = "gymora-checkin-a1") =
        JSONObject(
            """{"id":"a1","external_id":"$externalId","activity":"gym_training","title":"Training bei Studio Nord",
               "start":"$start","end":"$end","duration_minutes":65,"gym":{"name":"Studio Nord","city":"Zürich"}}""",
        )

    @Test
    fun parsesTheExportFormat() {
        val training = TrainingInput.parse(json())!!
        assertEquals("gymora-checkin-a1", training.externalId)
        assertEquals(Instant.parse("2026-12-17T17:00:00Z"), training.start)
        assertEquals(Instant.parse("2026-12-17T18:05:00Z"), training.end)
        assertEquals("Studio Nord", training.gymName)
        assertEquals("Zürich", training.gymCity)
    }

    @Test
    fun acceptsAnOffsetInsteadOfZ() {
        assertEquals(Instant.parse("2026-12-17T17:00:00Z"), TrainingInput.parse(json(start = "2026-12-17T18:00:00+01:00"))!!.start)
    }

    @Test
    fun rejectsMalformedTrainings() {
        assertNull(TrainingInput.parse(json(externalId = "other-1")))
        assertNull(TrainingInput.parse(json(end = "2026-12-17T17:00:00.000Z")))
        assertNull(TrainingInput.parse(json(start = "gestern")))
    }

    @Test
    fun leavesAMissingCityEmpty() {
        val input = json().apply { put("gym", JSONObject().put("name", "Studio Nord").put("city", JSONObject.NULL)) }
        assertNull(TrainingInput.parse(input)!!.gymCity)
    }
}
