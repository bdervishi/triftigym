package ch.trifti.gymora.health

import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.ExerciseSessionRecord
import java.time.Instant
import java.time.ZoneId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class ExerciseRecordsTest {
    private val exercises = listOf("squat", "leg_press", "bench_press", "shoulder_press", "biceps_curl", "row", "lat_pulldown")
    private val start = Instant.parse("2026-12-17T17:00:00Z")

    private fun training(sets: List<SetInput>) = TrainingInput(
        id = "a1", externalId = "gymora-checkin-a1", title = "Training bei Studio Nord",
        start = start, end = start.plusSeconds(3600), gymName = "Studio Nord", gymCity = "Zürich", sets = sets,
    )

    @Test
    fun everyCameraCoachExerciseHasItsOwnStrengthSegment() {
        // ExerciseSessionRecord refuses segment types that do not fit the session type, so building it is the check.
        val sets = exercises.mapIndexed { index, exercise ->
            val setStart = start.plusSeconds(60L + index * 300L)
            SetInput(exercise, exercise, 8 + index, setStart, setStart.plusSeconds(120))
        }
        val record = ExerciseRecords.build(training(sets), ZoneId.of("Europe/Zurich").rules)
        assertEquals(ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, record.exerciseType)
        assertEquals(exercises.size, record.segments.size)
        assertEquals(exercises.map(ExerciseRecords::segmentType), record.segments.map { it.segmentType })
        assertEquals(8, record.segments.first().repetitions)
        record.segments.forEach { assertNotEquals(ExerciseSegment.EXERCISE_SEGMENT_TYPE_UNKNOWN, it.segmentType) }
        assertEquals(exercises.size, record.segments.map { it.segmentType }.toSet().size)
    }

    @Test
    fun keepsTitleNotesAndTheDuplicateKey() {
        val record = ExerciseRecords.build(training(emptyList()), ZoneId.of("Europe/Zurich").rules)
        assertEquals("Training bei Studio Nord", record.title)
        assertEquals("Studio Nord, Zürich", record.notes)
        assertEquals("gymora-checkin-a1", record.metadata.clientRecordId)
        assertEquals(1L, record.metadata.clientRecordVersion)
        assertEquals(3600L, record.startZoneOffset!!.totalSeconds.toLong())
        assertEquals(emptyList<ExerciseSegment>(), record.segments)
    }

    @Test
    fun anUnknownExerciseStillFits() {
        assertEquals(ExerciseSegment.EXERCISE_SEGMENT_TYPE_UNKNOWN, ExerciseRecords.segmentType("plank"))
        val set = SetInput("plank", "plank", 1, start.plusSeconds(60), start.plusSeconds(120))
        assertEquals(1, ExerciseRecords.build(training(listOf(set)), ZoneId.of("Europe/Zurich").rules).segments.size)
    }

    @Test(expected = IllegalArgumentException::class)
    fun healthConnectRefusesASegmentThatDoesNotFit() {
        // Proves the check above is real: a swimming segment is not allowed in a strength training.
        ExerciseSessionRecord(
            startTime = start, startZoneOffset = null, endTime = start.plusSeconds(3600), endZoneOffset = null,
            metadata = androidx.health.connect.client.records.metadata.Metadata.manualEntry(),
            exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
            segments = listOf(ExerciseSegment(start.plusSeconds(60), start.plusSeconds(120), ExerciseSegment.EXERCISE_SEGMENT_TYPE_SWIMMING_FREESTYLE, 0)),
        )
    }
}
