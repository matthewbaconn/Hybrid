import Foundation
import CryptoKit
import HealthKit
import WorkoutKit

// Planned workouts for the Apple Watch (Dec 21, Build 11). plan.js appleWeek() describes the next 7 days, this file turns each
// one into a WorkoutKit plan and keeps the watch's list the same as Mileset's. No Capacitor or UIKit in here, so
// tools/watch-test can build it on its own and check every kind of workout. The page talks to it through MilesetWatchPlugin.

struct WatchStep: Codable {
    var work: Int
    var name: String?
    var sec: Double?      // neither sec nor m: the step is open and the athlete moves on from the watch
    var m: Double?
    var hr: [Double]?     // [low, high] beats a minute
    var mps: [Double]?    // [low, high] metres a second
}

struct WatchBlock: Codable {
    var n: Int
    var steps: [WatchStep]
}

struct WatchWorkout: Codable {
    var act: String
    var loc: String
    var name: String
    var warm: WatchStep?
    var cool: WatchStep?
    var blocks: [WatchBlock]
}

struct WatchItem: Codable {
    var key: String       // "2026-12-22-0": the day and its place in that day
    var date: String
    var order: Int
    var w: WatchWorkout
}

@available(iOS 17.0, watchOS 10.0, macOS 15.0, *)
enum WatchWorkouts {
    // MARK: building

    static func activity(_ act: String) -> HKWorkoutActivityType {
        switch act {
        case "running": return .running
        case "cycling": return .cycling
        case "swimming": return .swimming
        case "walking": return .walking
        case "strength": return .traditionalStrengthTraining
        case "mixed": return .mixedCardio
        default: return .highIntensityIntervalTraining
        }
    }

    // Step names ("Back squat · 5") came with iOS 18. Before that a lift would be twenty steps that all look the same.
    static var stepNames: Bool {
        if #available(iOS 18.0, watchOS 11.0, macOS 15.0, *) { return true }
        return false
    }

    // A mile arrives as 1609 m: say 1 mile, so the watch doesn't count down from 0.99.
    static func distance(_ m: Double) -> WorkoutGoal {
        let twentieths = (m / 1609.344 * 20).rounded()
        if twentieths > 0, abs(twentieths / 20 * 1609.344 - m) <= 1, m.truncatingRemainder(dividingBy: 50) != 0 {
            return .distance(twentieths / 20, .miles)
        }
        return .distance(m, .meters)
    }

    static func goal(_ s: WatchStep, _ a: HKWorkoutActivityType, _ l: HKWorkoutSessionLocationType) -> WorkoutGoal {
        var g = WorkoutGoal.open
        if let sec = s.sec, sec > 0 { g = .time(sec, .seconds) } else if let m = s.m, m > 0 { g = distance(m) }
        return CustomWorkout.supportsGoal(g, activity: a, location: l) ? g : .open
    }

    static func alert(_ s: WatchStep, _ a: HKWorkoutActivityType, _ l: HKWorkoutSessionLocationType) -> (any WorkoutAlert)? {
        var found: (any WorkoutAlert)?
        if let h = s.hr, h.count == 2, h[0] > 0, h[1] > h[0] {
            let bpm = WorkoutAlertMetric.countPerMinute
            found = HeartRateRangeAlert(target: Measurement(value: h[0], unit: bpm)...Measurement(value: h[1], unit: bpm))
        } else if let v = s.mps, v.count == 2, v[0] > 0, v[1] > v[0] {
            found = SpeedRangeAlert(target: Measurement(value: v[0], unit: UnitSpeed.metersPerSecond)...Measurement(value: v[1], unit: UnitSpeed.metersPerSecond), metric: .current)
        }
        guard let al = found, CustomWorkout.supportsAlert(al, activity: a, location: l) else { return nil }
        return al
    }

    static func step(_ s: WatchStep, _ a: HKWorkoutActivityType, _ l: HKWorkoutSessionLocationType) -> WorkoutStep {
        if #available(iOS 18.0, watchOS 11.0, macOS 15.0, *) {
            let name = (s.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return WorkoutStep(goal: goal(s, a, l), alert: alert(s, a, l), displayName: name.isEmpty ? nil : name)
        }
        return WorkoutStep(goal: goal(s, a, l), alert: alert(s, a, l))
    }

    static func workout(_ w: WatchWorkout) -> WorkoutPlan.Workout {
        let a = activity(w.act), l: HKWorkoutSessionLocationType = w.loc == "indoor" ? .indoor : .outdoor
        let needsNames = ["strength", "mixed", "hiit"].contains(w.act)
        let blocks = w.blocks.filter { !$0.steps.isEmpty }
        guard CustomWorkout.supportsActivity(a), !blocks.isEmpty, stepNames || !needsNames else {
            // An older watch still gets the session under its name, as one workout it counts from start to finish.
            return .goal(SingleGoalWorkout(activity: a, location: l, swimmingLocation: a == .swimming ? .pool : .unknown, goal: .open))
        }
        return .custom(CustomWorkout(
            activity: a, location: l, displayName: w.name,
            warmup: w.warm.map { step($0, a, l) },
            blocks: blocks.map { b in
                IntervalBlock(steps: b.steps.map { IntervalStep($0.work == 1 ? .work : .recovery, step: step($0, a, l)) }, iterations: max(1, min(99, b.n)))
            },
            cooldown: w.cool.map { step($0, a, l) }))
    }

    // The same workout on the same day always gets the same id, and any change to it a new one. That is how sync tells
    // what is already on the watch.
    static func id(_ item: WatchItem) -> UUID {
        let enc = JSONEncoder(); enc.outputFormatting = [.sortedKeys]
        let body = (try? enc.encode(item)) ?? Data(item.key.utf8)
        var b = Array(SHA256.hash(data: Data("mileset-watch-1".utf8) + body).prefix(16))
        b[6] = (b[6] & 0x0F) | 0x50; b[8] = (b[8] & 0x3F) | 0x80
        return UUID(uuid: (b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]))
    }

    static func plan(_ item: WatchItem) -> WorkoutPlan { WorkoutPlan(workout(item.w), id: id(item)) }

    // 7:00 that morning, a minute apart so two sessions keep their order. Later today when 7:00 has passed.
    static func when(_ item: WatchItem, now: Date = Date(), calendar: Calendar = .current) -> DateComponents? {
        let p = item.date.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        var cal = Calendar(identifier: .gregorian); cal.timeZone = calendar.timeZone
        guard var at = cal.date(from: DateComponents(year: p[0], month: p[1], day: p[2], hour: 7, minute: item.order)) else { return nil }
        if at <= now {
            guard cal.isDate(at, inSameDayAs: now) else { return nil }          // a day that has gone
            let end = cal.date(bySettingHour: 23, minute: 59, second: 0, of: now) ?? now
            at = min(now.addingTimeInterval(Double(5 + item.order) * 60), end)
        }
        return cal.dateComponents([.year, .month, .day, .hour, .minute], from: at)
    }

    // MARK: the watch's list

    static func stateName(_ s: WorkoutScheduler.AuthorizationState) -> String {
        switch s {
        case .authorized: return "on"
        case .denied: return "denied"
        case .restricted: return "restricted"
        case .notDetermined: return "ask"
        @unknown default: return "ask"
        }
    }

    // Makes the list match `items`: what changed, moved or was finished comes off, what's new goes on, the rest is left
    // alone. A workout done from the watch stays for the week Apple shows it.
    static func sync(_ items: [WatchItem], now: Date = Date()) async -> (added: Int, removed: Int, total: Int) {
        let sch = WorkoutScheduler.shared, want = Dictionary(items.map { (id($0), $0) }, uniquingKeysWith: { a, _ in a })
        let weekAgo = now.addingTimeInterval(-7 * 86400)
        var have = Set<UUID>(), kept = 0, removed = 0
        for s in await sch.scheduledWorkouts {
            let day = Calendar(identifier: .gregorian).date(from: s.date) ?? now
            if s.complete ? day > weekAgo : (want[s.plan.id] != nil && !have.contains(s.plan.id)) { have.insert(s.plan.id); kept += 1; continue }
            await sch.remove(s.plan, at: s.date); removed += 1
        }
        var added = 0
        for item in items.sorted(by: { ($0.date, $0.order) < ($1.date, $1.order) }) where !have.contains(id(item)) {
            guard kept + added < WorkoutScheduler.maxAllowedScheduledWorkoutCount, let at = when(item, now: now) else { continue }
            await sch.schedule(plan(item), at: at); have.insert(id(item)); added += 1
        }
        let total = await sch.scheduledWorkouts.filter { want[$0.plan.id] != nil }.count      // what Apple says it holds, not what was asked for
        return (added, removed, total)
    }
}
