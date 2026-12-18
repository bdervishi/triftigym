package ch.trifti.gymora.health

import androidx.health.connect.client.records.ExerciseSegment
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import java.time.zone.ZoneRules

/** Builds the Health Connect record for one training. Pure, so it can be checked without a device. */
object ExerciseRecords {
    /**
     * Camera coach exercise to Health Connect segment type. Every type here must be allowed in a strength training
     * session (ExerciseRecordsTest checks that). Health Connect has no cable or machine row, so a row is weightlifting.
     */
    fun segmentType(exercise: String): Int = when (exercise) {
        "squat" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_SQUAT
        "leg_press" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_LEG_PRESS
        "bench_press" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_BENCH_PRESS
        "shoulder_press" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_SHOULDER_PRESS
        "biceps_curl" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_ARM_CURL
        "row" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_WEIGHTLIFTING
        "lat_pulldown" -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_LAT_PULL_DOWN
        else -> ExerciseSegment.EXERCISE_SEGMENT_TYPE_UNKNOWN
    }

    fun build(training: TrainingInput, zone: ZoneRules): ExerciseSessionRecord {
        val notes = listOf(training.gymName, training.gymCity).filter { !it.isNullOrEmpty() }.joinToString(", ")
        return ExerciseSessionRecord(
            startTime = training.start,
            startZoneOffset = zone.getOffset(training.start),
            endTime = training.end,
            endZoneOffset = zone.getOffset(training.end),
            // Same clientRecordId again (for example after a reinstall) updates instead of duplicating.
            metadata = Metadata.activelyRecorded(
                device = Device(type = Device.TYPE_PHONE),
                clientRecordId = training.externalId,
                clientRecordVersion = 1L,
            ),
            // Exercise type to confirm (concept: open questions). A gym visit is mostly strength training.
            exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
            title = training.title,
            notes = notes.ifEmpty { null },
            segments = training.sets.map { set ->
                ExerciseSegment(
                    startTime = set.start,
                    endTime = set.end,
                    segmentType = segmentType(set.exercise),
                    repetitions = set.repetitions,
                )
            },
        )
    }
}
