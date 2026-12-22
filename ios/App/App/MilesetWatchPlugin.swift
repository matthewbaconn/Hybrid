import Foundation
import Capacitor
import WorkoutKit

// Send to Apple Watch: the page (index.html appleWatch*) asks for the state, turns it on, and sends the next 7 days. Apple's
// Workout app on the watch shows them. Nothing is read from the watch here and no health data passes through.
@objc(MilesetWatchPlugin)
public class MilesetWatchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetWatchPlugin"
    public let jsName = "MilesetWatch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    // One sync at a time: two at once would each see the other's workouts as missing and add them twice.
    private var last: Task<Void, Never>?
    private func queued(_ work: @escaping () async -> Void) {
        DispatchQueue.main.async {
            let before = self.last
            self.last = Task { await before?.value; await work() }
        }
    }

    // state: old (needs iOS 17), none (this iPhone can't), ask, on, denied, restricted
    @objc func status(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else { call.resolve(["state": "old"]); return }
        guard WorkoutScheduler.isSupported else { call.resolve(["state": "none"]); return }
        queued { call.resolve(["state": WatchWorkouts.stateName(await WorkoutScheduler.shared.authorizationState)]) }
    }

    @objc func request(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else { call.resolve(["state": "old"]); return }
        guard WorkoutScheduler.isSupported else { call.resolve(["state": "none"]); return }
        queued { call.resolve(["state": WatchWorkouts.stateName(await WorkoutScheduler.shared.requestAuthorization())]) }
    }

    // items: plan.js appleWeek(). An item this version can't read is an error, never a half-empty watch.
    @objc func sync(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else { call.resolve(["state": "old"]); return }
        guard WorkoutScheduler.isSupported else { call.resolve(["state": "none"]); return }
        guard let raw = call.getArray("items"), let data = try? JSONSerialization.data(withJSONObject: raw),
              let items = try? JSONDecoder().decode([WatchItem].self, from: data) else { call.reject("unreadable workouts"); return }
        queued {
            let state = WatchWorkouts.stateName(await WorkoutScheduler.shared.authorizationState)
            guard state == "on" else { call.resolve(["state": state]); return }
            let r = await WatchWorkouts.sync(items)
            call.resolve(["state": state, "added": r.added, "removed": r.removed, "total": r.total])
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *), WorkoutScheduler.isSupported else { call.resolve(); return }
        queued { await WorkoutScheduler.shared.removeAllWorkouts(); call.resolve() }
    }
}
