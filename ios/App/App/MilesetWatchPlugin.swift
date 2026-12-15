import Foundation
import Capacitor
import CryptoKit
import HealthKit
#if canImport(WorkoutKit)
import WorkoutKit
#endif

// Send planned workouts to Apple Watch (Dec 15). The page builds each workout the same way it does for Garmin
// (HP.garminWorkout in plan.js: steps, reps, distances in meters, pace targets in m/s or heart rate in bpm) and passes
// the next 7 days here. WorkoutKit's WorkoutScheduler puts them in the Workout app on the paired Apple Watch, under
// Scheduled, so a run starts with its warm-up, reps and pace alerts like it does on a Garmin. No watch app is needed.
// Needs iOS 17 and watchOS 10; on older phones status() reports supported: false and the page shows nothing new.
// A workout's id comes from its key and contents, so sending the same week again changes nothing and a changed
// workout replaces the old one. Workouts this app scheduled that are no longer in the plan are taken off the watch.
@objc(MilesetWatchPlugin)
public class MilesetWatchPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetWatchPlugin"
    public let jsName = "MilesetWatch"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(WorkoutKit)
        if #available(iOS 17.0, *), WorkoutScheduler.isSupported {
            Task {
                let state = await WorkoutScheduler.shared.authorizationState
                var count = 0
                if state == .authorized { count = await WorkoutScheduler.shared.scheduledWorkouts.filter { !$0.complete }.count }
                call.resolve(["supported": true, "state": Self.name(of: state), "scheduled": count])
            }
            return
        }
        #endif
        call.resolve(["supported": false, "state": "unsupported", "scheduled": 0])
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        #if canImport(WorkoutKit)
        if #available(iOS 17.0, *), WorkoutScheduler.isSupported {
            Task {
                let state = await WorkoutScheduler.shared.requestAuthorization()
                call.resolve(["supported": true, "state": Self.name(of: state)])
            }
            return
        }
        #endif
        call.resolve(["supported": false, "state": "unsupported"])
    }

    // workouts: [{key: "YYYY-MM-DD-i", date: "YYYY-MM-DD", time: "HH:MM", venue: "outside"|"treadmill", w: {garmin workout}}]
    @objc func sync(_ call: CAPPluginCall) {
        #if canImport(WorkoutKit)
        if #available(iOS 17.0, *), WorkoutScheduler.isSupported {
            let items = (call.getArray("workouts") as? [[String: Any]]) ?? []
            Task {
                let scheduler = WorkoutScheduler.shared
                var state = await scheduler.authorizationState
                if state == .notDetermined { state = await scheduler.requestAuthorization() }
                guard state == .authorized else {
                    call.resolve(["ok": false, "why": "not_allowed", "state": Self.name(of: state)])
                    return
                }
                var want: [String: (WorkoutPlan, DateComponents)] = [:]
                var skipped = 0
                for item in items.prefix(WorkoutScheduler.maxAllowedScheduledWorkoutCount) {
                    guard let key = item["key"] as? String, let w = item["w"] as? [String: Any],
                          let when = Self.components(item["date"] as? String, item["time"] as? String),
                          let workout = Self.workout(from: w, indoor: (item["venue"] as? String) == "treadmill") else { skipped += 1; continue }
                    let id = Self.uuid(key + "|" + (item["date"] as? String ?? "") + "|" + (item["time"] as? String ?? "") + "|" + Self.fingerprint(w))
                    want[id.uuidString] = (WorkoutPlan(workout, id: id), when)
                }
                let have = await scheduler.scheduledWorkouts
                var removed = 0, added = 0
                var kept = Set<String>()
                for s in have {
                    let id = "\(s.plan.id)"
                    if want[id] != nil && !s.complete { kept.insert(id); continue }
                    if s.complete { continue }   // finished workouts stay as Apple shows them
                    await scheduler.remove(s.plan, at: s.date); removed += 1
                }
                for (id, pair) in want where !kept.contains(id) {
                    await scheduler.schedule(pair.0, at: pair.1); added += 1
                }
                call.resolve(["ok": true, "added": added, "removed": removed, "skipped": skipped, "scheduled": want.count])
            }
            return
        }
        #endif
        call.resolve(["ok": false, "why": "unsupported"])
    }

    @objc func clear(_ call: CAPPluginCall) {
        #if canImport(WorkoutKit)
        if #available(iOS 17.0, *), WorkoutScheduler.isSupported {
            Task {
                await WorkoutScheduler.shared.removeAllWorkouts()
                call.resolve(["ok": true])
            }
            return
        }
        #endif
        call.resolve(["ok": false, "why": "unsupported"])
    }

    // ---------- helpers ----------

    private static func uuid(_ s: String) -> UUID {
        var b = Array(SHA256.hash(data: Data(s.utf8)).prefix(16))
        b[6] = (b[6] & 0x0F) | 0x50; b[8] = (b[8] & 0x3F) | 0x80   // name-based (v5-style) so it is a valid UUID
        return UUID(uuid: (b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]))
    }

    private static func fingerprint(_ w: [String: Any]) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: w, options: [.sortedKeys]) else { return "" }
        return SHA256.hash(data: d).map { String(format: "%02x", $0) }.joined()
    }

    private static func components(_ date: String?, _ time: String?) -> DateComponents? {
        guard let date = date else { return nil }
        let d = date.split(separator: "-").compactMap { Int($0) }
        guard d.count == 3 else { return nil }
        let t = (time ?? "07:00").split(separator: ":").compactMap { Int($0) }
        var c = DateComponents()
        c.calendar = Calendar.current; c.timeZone = TimeZone.current
        c.year = d[0]; c.month = d[1]; c.day = d[2]
        c.hour = t.count > 0 ? min(max(t[0], 0), 23) : 7
        c.minute = t.count > 1 ? min(max(t[1], 0), 59) : 0
        return c
    }

    private static func num(_ v: Any?) -> Double? {
        if let d = v as? Double { return d }
        if let i = v as? Int { return Double(i) }
        if let n = v as? NSNumber { return n.doubleValue }
        return nil
    }

    #if canImport(WorkoutKit)
    @available(iOS 17.0, *)
    private static func name(of s: WorkoutScheduler.AuthorizationState) -> String {
        switch s {
        case .authorized: return "authorized"
        case .denied: return "denied"
        case .notDetermined: return "not_determined"
        case .restricted: return "restricted"
        @unknown default: return "unknown"
        }
    }

    @available(iOS 17.0, *)
    private static func activity(_ sport: String) -> HKWorkoutActivityType {
        switch sport {
        case "RUNNING": return .running
        case "CYCLING": return .cycling
        case "LAP_SWIMMING": return .swimming
        case "STRENGTH_TRAINING": return .traditionalStrengthTraining
        default: return .mixedCardio
        }
    }

    @available(iOS 17.0, *)
    private static func goal(_ st: [String: Any]) -> WorkoutGoal {
        let type = st["durationType"] as? String ?? "OPEN", v = num(st["durationValue"]) ?? 0
        if type == "DISTANCE" && v > 0 { return .distance(v, .meters) }
        if type == "TIME" && v > 0 { return .time(v, .seconds) }
        return .open
    }

    @available(iOS 17.0, *)
    private static func alert(_ st: [String: Any], activity: HKWorkoutActivityType, location: HKWorkoutSessionLocationType) -> (any WorkoutAlert)? {
        guard let lo = num(st["targetValueLow"]), let hi = num(st["targetValueHigh"]), lo > 0, hi > 0 else { return nil }
        let a = min(lo, hi), b = max(lo, hi)
        var out: (any WorkoutAlert)?
        switch st["targetType"] as? String {
        case "PACE":   // Garmin sends speed in m/s: low = the slow end, high = the fast end
            out = SpeedRangeAlert(target: Measurement(value: a, unit: UnitSpeed.metersPerSecond)...Measurement(value: b, unit: UnitSpeed.metersPerSecond), metric: .current)
        case "HEART_RATE":   // bpm, given to WorkoutKit as beats per second
            out = HeartRateRangeAlert(target: Measurement(value: a / 60.0, unit: UnitFrequency.hertz)...Measurement(value: b / 60.0, unit: UnitFrequency.hertz))
        default: out = nil
        }
        if let o = out, !CustomWorkout.supportsAlert(o, activity: activity, location: location) { return nil }
        return out
    }

    @available(iOS 17.0, *)
    private static func step(_ st: [String: Any], activity: HKWorkoutActivityType, location: HKWorkoutSessionLocationType) -> WorkoutStep {
        var g = goal(st)
        if !CustomWorkout.supportsGoal(g, activity: activity, location: location) { g = .open }
        let a = alert(st, activity: activity, location: location)
        if #available(iOS 18.0, *) {
            let name = String((st["description"] as? String ?? "").prefix(60))
            return WorkoutStep(goal: g, alert: a, displayName: name.isEmpty ? nil : name)
        }
        return WorkoutStep(goal: g, alert: a)
    }

    // Garmin's workout JSON (plan.js garminWorkout0) to a WorkoutKit plan. A warm-up step at the start and a cool-down step
    // at the end become the workout's warm-up and cool-down; each other step is a block, and a repeat becomes a block run
    // that many times with its work and recovery steps. Sessions Apple's custom workouts can't hold become a single goal.
    @available(iOS 17.0, *)
    static func workout(from w: [String: Any], indoor: Bool) -> WorkoutPlan.Workout? {
        let sport = w["sport"] as? String ?? "CARDIO_TRAINING"
        let act = activity(sport)
        let loc: HKWorkoutSessionLocationType = indoor || sport == "STRENGTH_TRAINING" || sport == "CARDIO_TRAINING" ? .indoor : (sport == "LAP_SWIMMING" ? .indoor : .outdoor)
        let title = String((w["workoutName"] as? String ?? "Mileset").prefix(60))
        let segs = w["segments"] as? [[String: Any]] ?? []
        var steps = (segs.first?["steps"] as? [[String: Any]]) ?? []
        if steps.isEmpty { return nil }

        // strength, swims and other cardio are one timed or open step: a single-goal workout reads best for those
        let simple = sport == "STRENGTH_TRAINING" || sport == "LAP_SWIMMING" || sport == "CARDIO_TRAINING"
        if simple || !CustomWorkout.supportsActivity(act) {
            var g: WorkoutGoal = .open
            if sport != "STRENGTH_TRAINING", steps.count == 1 { g = goal(steps[0]) }
            if !SingleGoalWorkout.supportsActivity(act) { return nil }
            if !SingleGoalWorkout.supportsGoal(g, activity: act, location: loc) { g = .open }
            let swim: HKWorkoutSwimmingLocationType = sport == "LAP_SWIMMING" ? .pool : .unknown
            return .goal(SingleGoalWorkout(activity: act, location: loc, swimmingLocation: swim, goal: g))
        }

        var warm: WorkoutStep?, cool: WorkoutStep?
        if let f = steps.first, (f["intensity"] as? String) == "WARMUP", (f["type"] as? String) != "WorkoutRepeatStep" {
            warm = step(f, activity: act, location: loc); steps.removeFirst()
        }
        if let l = steps.last, (l["intensity"] as? String) == "COOLDOWN", (l["type"] as? String) != "WorkoutRepeatStep" {
            cool = step(l, activity: act, location: loc); steps.removeLast()
        }
        var blocks: [IntervalBlock] = []
        for st in steps {
            if (st["type"] as? String) == "WorkoutRepeatStep" {
                let n = max(1, Int(num(st["repeatValue"]) ?? 1))
                let inner = (st["steps"] as? [[String: Any]]) ?? []
                let iv = inner.map { x -> IntervalStep in
                    let rec = (x["intensity"] as? String) == "RECOVERY" || (x["intensity"] as? String) == "REST"
                    return IntervalStep(rec ? .recovery : .work, step: step(x, activity: act, location: loc))
                }
                if !iv.isEmpty { blocks.append(IntervalBlock(steps: iv, iterations: min(n, 99))) }
            } else {
                let rec = (st["intensity"] as? String) == "RECOVERY" || (st["intensity"] as? String) == "REST"
                blocks.append(IntervalBlock(steps: [IntervalStep(rec ? .recovery : .work, step: step(st, activity: act, location: loc))], iterations: 1))
            }
        }
        if blocks.isEmpty {   // only a warm-up and cool-down: keep them as one work block so the workout isn't empty
            let only = [warm, cool].compactMap { $0 }.map { IntervalStep(.work, step: $0) }
            if only.isEmpty { return nil }
            blocks = [IntervalBlock(steps: only, iterations: 1)]; warm = nil; cool = nil
        }
        return .custom(CustomWorkout(activity: act, location: loc, displayName: title, warmup: warm, blocks: blocks, cooldown: cool))
    }
    #endif
}
