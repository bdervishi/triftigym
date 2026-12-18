import Foundation

/// One camera coach set as the web app sends it (lib/health-export.ts, HealthExportSet).
struct SetInput {
    let exercise: String
    let label: String
    let repetitions: Int
    let start: Date
    let end: Date
}

/// One training as the web app sends it (lib/health-export.ts, HealthExportTraining).
struct TrainingInput {
    let id: String
    let externalId: String
    let title: String
    let start: Date
    let end: Date
    let gymName: String
    let gymCity: String?
    let sets: [SetInput]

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
            gymCity: gym?["city"] as? String,
            sets: parseSets(object["sets"] as? [Any], start: start, end: end)
        )
    }

    /// Sets HealthKit accepts as workout activities: inside the training, at least one repetition, oldest first,
    /// none overlapping the one before. Anything else is left out instead of failing the whole training.
    private static func parseSets(_ items: [Any]?, start: Date, end: Date) -> [SetInput] {
        let candidates: [SetInput] = (items ?? []).compactMap { item in
            guard let object = item as? [String: Any],
                  let exercise = object["exercise"] as? String, !exercise.isEmpty,
                  let repetitions = (object["repetitions"] as? NSNumber)?.intValue, repetitions >= 1,
                  let startText = object["start"] as? String, let setStart = parseDate(startText),
                  let endText = object["end"] as? String, let setEnd = parseDate(endText),
                  setEnd > setStart, setStart >= start, setEnd <= end else { return nil }
            let label = (object["label"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? exercise
            return SetInput(exercise: exercise, label: label, repetitions: repetitions, start: setStart, end: setEnd)
        }
        var sets: [SetInput] = []
        for candidate in candidates.sorted(by: { $0.start < $1.start }) where sets.last.map({ candidate.start >= $0.end }) ?? true {
            sets.append(candidate)
        }
        return sets
    }

    private static func parseDate(_ text: String) -> Date? {
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = withFraction.date(from: text) { return date }
        return ISO8601DateFormatter().date(from: text)
    }
}
