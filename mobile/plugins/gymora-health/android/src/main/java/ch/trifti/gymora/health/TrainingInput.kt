package ch.trifti.gymora.health

import java.time.Instant
import java.time.OffsetDateTime
import org.json.JSONObject

/** One training as the web app sends it (lib/health-export.ts, HealthExportTraining). */
data class TrainingInput(
    val id: String,
    val externalId: String,
    val title: String,
    val start: Instant,
    val end: Instant,
    val gymName: String,
    val gymCity: String?,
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
            return TrainingInput(id, externalId, title, start, end, gym?.optString("name").orEmpty(), city)
        }

        private fun parseInstant(text: String): Instant? =
            try { OffsetDateTime.parse(text).toInstant() } catch (_: Exception) { null }
    }
}
