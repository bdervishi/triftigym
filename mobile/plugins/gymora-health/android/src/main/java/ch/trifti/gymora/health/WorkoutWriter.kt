package ch.trifti.gymora.health

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import java.time.ZoneId

/** Writes Gymora trainings as exercise sessions into Health Connect. Write only: it never reads health data. */
class WorkoutWriter(context: Context, private val client: HealthConnectClient) {
    private val prefs = context.getSharedPreferences("gymora.healthExport", Context.MODE_PRIVATE)
    private val savedKey = "savedExternalIds"

    /** Ids written from this device, so a training is never written twice. */
    fun alreadySaved(externalId: String): Boolean =
        prefs.getStringSet(savedKey, emptySet())?.contains(externalId) == true

    private fun markSaved(externalId: String) {
        val ids = HashSet(prefs.getStringSet(savedKey, emptySet()) ?: emptySet())
        ids.add(externalId)
        prefs.edit().putStringSet(savedKey, ids).apply()
    }

    suspend fun save(training: TrainingInput) {
        val zone = ZoneId.systemDefault().rules
        val notes = listOf(training.gymName, training.gymCity).filter { !it.isNullOrEmpty() }.joinToString(", ")
        val record = ExerciseSessionRecord(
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
        )
        client.insertRecords(listOf(record))
        markSaved(training.externalId)
    }
}
