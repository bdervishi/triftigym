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

    private fun set(exercise: String, start: String, end: String, repetitions: Int = 10) =
        JSONObject().put("exercise", exercise).put("label", exercise).put("repetitions", repetitions).put("start", start).put("end", end)

    @Test
    fun readsTheSetsOldestFirst() {
        val input = json().put("sets", org.json.JSONArray()
            .put(set("biceps_curl", "2026-12-17T17:30:00.000Z", "2026-12-17T17:33:00.000Z", 12))
            .put(set("squat", "2026-12-17T17:05:00.000Z", "2026-12-17T17:09:00.000Z")))
        val sets = TrainingInput.parse(input)!!.sets
        assertEquals(listOf("squat", "biceps_curl"), sets.map { it.exercise })
        assertEquals(12, sets[1].repetitions)
    }

    @Test
    fun leavesOutSetsHealthConnectWouldRefuse() {
        val input = json().put("sets", org.json.JSONArray()
            .put(set("squat", "2026-12-17T16:55:00.000Z", "2026-12-17T17:02:00.000Z"))
            .put(set("squat", "2026-12-17T17:05:00.000Z", "2026-12-17T17:10:00.000Z"))
            .put(set("row", "2026-12-17T17:08:00.000Z", "2026-12-17T17:12:00.000Z"))
            .put(set("row", "2026-12-17T17:20:00.000Z", "2026-12-17T17:22:00.000Z", 0))
            .put(set("row", "2026-12-17T17:30:00.000Z", "2026-12-17T17:30:00.000Z"))
            .put("kein Satz"))
        val sets = TrainingInput.parse(input)!!.sets
        assertEquals(1, sets.size)
        assertEquals(Instant.parse("2026-12-17T17:05:00Z"), sets[0].start)
    }

    @Test
    fun trainingsWithoutSetsStillParse() {
        assertEquals(emptyList<SetInput>(), TrainingInput.parse(json())!!.sets)
    }
}
