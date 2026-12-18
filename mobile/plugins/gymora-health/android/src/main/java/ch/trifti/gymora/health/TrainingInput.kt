package ch.trifti.gymora.health

import java.time.Instant
import java.time.OffsetDateTime
import org.json.JSONArray
import org.json.JSONObject

/** One camera coach set as the web app sends it (lib/health-export.ts, HealthExportSet). */
data class SetInput(
    val exercise: String,
    val label: String,
    val repetitions: Int,
    val start: Instant,
    val end: Instant,
)

/** One training as the web app sends it (lib/health-export.ts, HealthExportTraining). */
data class TrainingInput(
    val id: String,
    val externalId: String,
    val title: String,
    val start: Instant,
    val end: Instant,
    val gymName: String,
    val gymCity: String?,
    val sets: List<SetInput> = emptyList(),
) {
    companion object {
        /** Null for anything malformed: missing fields, a foreign id, or an end that is not after the start. */
        fun parse(json: JSONObject): TrainingInput? {
            val id = json.optString("id")
            val externalId = json.optString("external_id")
            val title = json.optString("title")
            if (id.isEmpty() || !externalId.startsWith("gymora-") || title.isEmpty()) return null
            val start = parseInstant(json.optString("start")) ?: return null
            val end = parseInstant(json.optString("end")) ?: return null
            if (!end.isAfter(start)) return null
            val gym = json.optJSONObject("gym")
            val city = gym?.optString("city")?.takeIf { it.isNotEmpty() && it != "null" }
            val sets = parseSets(json.optJSONArray("sets"), start, end)
            return TrainingInput(id, externalId, title, start, end, gym?.optString("name").orEmpty(), city, sets)
        }

        /**
         * Sets Health Connect accepts as segments: inside the training, at least one repetition, oldest first,
         * none overlapping the one before. Anything else is left out instead of failing the whole training.
         */
        private fun parseSets(array: JSONArray?, start: Instant, end: Instant): List<SetInput> {
            if (array == null) return emptyList()
            val candidates = (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                val exercise = item.optString("exercise")
                val repetitions = item.optInt("repetitions", 0)
                val setStart = parseInstant(item.optString("start")) ?: return@mapNotNull null
                val setEnd = parseInstant(item.optString("end")) ?: return@mapNotNull null
                if (exercise.isEmpty() || repetitions < 1 || !setEnd.isAfter(setStart)) return@mapNotNull null
                if (setStart.isBefore(start) || setEnd.isAfter(end)) return@mapNotNull null
                SetInput(exercise, item.optString("label").ifEmpty { exercise }, repetitions, setStart, setEnd)
            }.sortedBy { it.start }
            val sets = mutableListOf<SetInput>()
            for (set in candidates) {
                if (sets.isEmpty() || !set.start.isBefore(sets.last().end)) sets.add(set)
            }
            return sets
        }

        private fun parseInstant(text: String): Instant? =
            try { OffsetDateTime.parse(text).toInstant() } catch (_: Exception) { null }
    }
}
