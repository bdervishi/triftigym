import Foundation

/// One training as the web app sends it (lib/health-export.ts, HealthExportTraining).
struct TrainingInput {
    let id: String
    let externalId: String
    let title: String
    let start: Date
    let end: Date
    let gymName: String
    let gymCity: String?

    /// Nil for anything malformed: missing fields, a foreign id, or an end that is not after the start.
    static func parse(_ object: [String: Any]) -> TrainingInput? {
        guard let id = object["id"] as? String, !id.isEmpty,
              let externalId = object["external_id"] as? String, externalId.hasPrefix("gymora-"),
              let title = object["title"] as? String,
              let startText = object["start"] as? String, let start = parseDate(startText),
              let endText = object["end"] as? String, let end = parseDate(endText),
              end > start else { return nil }
        let gym = object["gym"] as? [String: Any]
        return TrainingInput(
            id: id,
            externalId: externalId,
            title: title,
            start: start,
            end: end,
            gymName: gym?["name"] as? String ?? "",
            gymCity: gym?["city"] as? String
        )
    }

    private static func parseDate(_ text: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }
}
