package ch.trifti.gymora.health

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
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
        client.insertRecords(listOf(ExerciseRecords.build(training, ZoneId.systemDefault().rules)))
        markSaved(training.externalId)
    }
}
