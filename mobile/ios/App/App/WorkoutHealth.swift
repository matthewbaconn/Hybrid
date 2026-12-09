import Capacitor
import HealthKit

final class MilesetBridgeController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WorkoutHealth())
    }
}

@objc(WorkoutHealth)
final class WorkoutHealth: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WorkoutHealth"
    let jsName = "WorkoutHealth"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "readWorkouts", returnType: CAPPluginReturnPromise)].compactMap { $0 }
    private let store = HKHealthStore()

    @objc func readWorkouts(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Apple Health is unavailable on this device.")
            return
        }
        let type = HKObjectType.workoutType()
        store.requestAuthorization(toShare: [], read: [type]) { [weak self] success, error in
            guard let self, success, error == nil else {
                call.reject("Workout access is unavailable. You can still complete sessions manually.")
                return
            }
            let calendar = Calendar.current
            let now = Date()
            let since = calendar.date(byAdding: .day, value: -29, to: calendar.startOfDay(for: now))!
            let predicate = HKQuery.predicateForSamples(withStart: since, end: now, options: .strictStartDate)
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
                guard error == nil else {
                    call.reject("Couldn’t read workouts. Try again after unlocking your iPhone.")
                    return
                }
                let day = DateFormatter()
                day.locale = Locale(identifier: "en_US_POSIX")
                day.calendar = Calendar(identifier: .gregorian)
                day.timeZone = .current
                day.dateFormat = "yyyy-MM-dd"
                var rows = [[String: String]]()
                var seen = Set<String>()
                for workout in samples as? [HKWorkout] ?? [] {
                    let source = workout.sourceRevision.source.bundleIdentifier.lowercased()
                    guard !source.contains("garmin"), !source.contains("strava"), workout.duration > 0 else { continue }
                    let kind: String
                    switch workout.workoutActivityType {
                    case .running: kind = "run"
                    case .walking: kind = "walk"
                    case .cycling: kind = "bike"
                    case .swimming: kind = "swim"
                    case .traditionalStrengthTraining, .functionalStrengthTraining: kind = "lift"
                    default: continue
                    }
                    let date = day.string(from: workout.startDate)
                    if seen.insert(date + kind).inserted { rows.append(["date": date, "kind": kind]) }
                }
                call.resolve(["workouts": rows])
            }
            self.store.execute(query)
        }
    }
}

