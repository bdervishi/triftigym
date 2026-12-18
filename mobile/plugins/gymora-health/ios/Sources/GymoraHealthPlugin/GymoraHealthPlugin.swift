import Foundation
import Capacitor
import HealthKit

/// Capacitor plugin "GymoraHealth": lets the Gymora web app write completed trainings into Apple Health.
/// Asks only for permission to write workouts. Reads nothing from Apple Health.
@objc(GymoraHealthPlugin)
public class GymoraHealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "GymoraHealthPlugin"
    public let jsName = "GymoraHealth"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authorizationStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveTrainings", returnType: CAPPluginReturnPromise)
    ]

    private static let maxTrainingsPerCall = 200
    private let store = HKHealthStore()
    private lazy var writer = WorkoutWriter(store: store)

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable(), "platform": "ios"])
    }

    @objc func authorizationStatus(_ call: CAPPluginCall) {
        call.resolve(["status": statusText()])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else { return call.resolve(["status": "unavailable"]) }
        let toShare: Set<HKSampleType> = [HKObjectType.workoutType()]
        Task {
            do {
                try await self.store.requestAuthorization(toShare: toShare, read: [])
                call.resolve(["status": self.statusText()])
            } catch {
                call.reject("Apple Health hat die Anfrage nicht angenommen.", "authorization_failed", error)
            }
        }
    }

    @objc func saveTrainings(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            return call.reject("Apple Health ist auf diesem Gerät nicht verfügbar.", "unavailable")
        }
        guard store.authorizationStatus(for: HKObjectType.workoutType()) == .sharingAuthorized else {
            return call.reject("Gymora darf noch keine Trainings in Apple Health eintragen.", "not_authorized")
        }
        guard let items = call.getArray("trainings"), items.count <= Self.maxTrainingsPerCall else {
            return call.reject("Ungültige Trainingsliste.", "invalid_input")
        }
        let objects: [[String: Any]] = items.map { item in
            guard let object = item as? JSObject else { return [:] }
            return Dictionary(uniqueKeysWithValues: object.map { ($0.key, $0.value as Any) })
        }
        Task {
            var saved: [String] = []
            var skipped: [String] = []
            var failed: [[String: String]] = []
            for object in objects {
                guard let training = TrainingInput.parse(object) else {
                    if let id = object["id"] as? String { skipped.append(id) }
                    continue
                }
                if self.writer.alreadySaved(training.externalId) {
                    saved.append(training.id)
                    continue
                }
                do {
                    try await self.writer.save(training)
                    saved.append(training.id)
                } catch WorkoutWriteError.notSaved {
                    failed.append(["id": training.id, "code": "not_saved"])
                    break
                } catch {
                    failed.append(["id": training.id, "code": "save_failed", "message": error.localizedDescription])
                    break
                }
            }
            call.resolve(["saved": saved, "skipped": skipped, "failed": failed])
        }
    }

    private func statusText() -> String {
        guard HKHealthStore.isHealthDataAvailable() else { return "unavailable" }
        switch store.authorizationStatus(for: HKObjectType.workoutType()) {
        case .sharingAuthorized: return "authorized"
        case .sharingDenied: return "denied"
        default: return "not_determined"
        }
    }
}
