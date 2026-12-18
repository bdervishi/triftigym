import Foundation
import HealthKit

enum WorkoutWriteError: Error {
    /// finishWorkout returned no workout. Reported on iOS 26.4 and later while the device is locked.
    case notSaved
}

/// Writes Gymora trainings as workouts into Apple Health. Write only: it never reads health data.
final class WorkoutWriter {
    private let store: HKHealthStore
    private let defaults: UserDefaults
    private let savedKey = "gymora.healthExport.savedExternalIds"

    init(store: HKHealthStore, defaults: UserDefaults = .standard) {
        self.store = store
        self.defaults = defaults
    }

    /// Ids written from this device, so a training is never written twice.
    func alreadySaved(_ externalId: String) -> Bool {
        (defaults.stringArray(forKey: savedKey) ?? []).contains(externalId)
    }

    private func markSaved(_ externalId: String) {
        var ids = defaults.stringArray(forKey: savedKey) ?? []
        if !ids.contains(externalId) { ids.append(externalId) }
        defaults.set(ids, forKey: savedKey)
    }

    func save(_ training: TrainingInput) async throws {
        let configuration = HKWorkoutConfiguration()
        // Activity type to confirm (concept: open questions). A gym visit is mostly strength training.
        configuration.activityType = .traditionalStrengthTraining
        configuration.locationType = .indoor

        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
        try await builder.beginCollection(at: training.start)
        var metadata: [String: Any] = [
            // Same training again (for example after a reinstall) replaces instead of duplicating.
            HKMetadataKeySyncIdentifier: training.externalId,
            HKMetadataKeySyncVersion: NSNumber(value: 1),
            HKMetadataKeyIndoorWorkout: NSNumber(value: true),
            "GymoraTitle": training.title,
            "GymoraGym": training.gymName,
        ]
        if let city = training.gymCity, !city.isEmpty { metadata["GymoraCity"] = city }
        try await builder.addMetadata(metadata)
        try await builder.endCollection(at: training.end)
        guard try await builder.finishWorkout() != nil else { throw WorkoutWriteError.notSaved }
        markSaved(training.externalId)
    }
}
