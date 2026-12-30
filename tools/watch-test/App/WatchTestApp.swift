import SwiftUI
import WorkoutKit

struct Picked: Codable { var kind: String?; var type: String; var title: String; var w: WatchWorkout }
struct Fixture: Codable { var pick: [Picked]; var all: [Picked] }

@main struct WatchTestApp: App { var body: some Scene { WindowGroup { Main() } } }

struct Main: View {
    let fx = try! JSONDecoder().decode(Fixture.self, from: Data(contentsOf: Bundle.main.url(forResource: "items", withExtension: "json")!))
    @State private var out = "ready"
    @State private var show = false
    @State private var plan: WorkoutPlan?

    // two a day from today, like a real week
    var week: [WatchItem] {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        return fx.pick.enumerated().map { i, p in
            let d = f.string(from: Calendar.current.date(byAdding: .day, value: i / 2, to: Date())!)
            return WatchItem(key: "\(d)-\(i % 2)", date: d, order: i % 2, w: p.w)
        }
    }

    // Apple's own answer for every different workout in the plans: is each part allowed, and does the plan survive being saved and read back
    func check() -> String {
        var bad: [String] = [], alerts = 0, named = 0, steps = 0, custom = 0
        for p in fx.all {
            let it = WatchItem(key: "2026-12-22-0", date: "2026-12-22", order: 0, w: p.w), pl = WatchWorkouts.plan(it)
            guard case .custom(let c) = pl.workout else { bad.append("\(p.title): not step by step"); continue }
            custom += 1
            let src = [p.w.warm].compactMap { $0 } + p.w.blocks.flatMap { $0.steps } + [p.w.cool].compactMap { $0 }
            let got = [c.warmup].compactMap { $0 } + c.blocks.flatMap { $0.steps.map { $0.step } } + [c.cooldown].compactMap { $0 }
            if src.count != got.count { bad.append("\(p.title): \(src.count) steps became \(got.count)") }
            if zip(c.blocks, p.w.blocks).contains(where: { $0.iterations != $1.n }) { bad.append("\(p.title): repeats differ") }
            for (a, b) in zip(src, got) {
                steps += 1
                if (a.sec != nil || a.m != nil), b.goal == .open { bad.append("\(p.title): \(a.name ?? "") lost its time or distance") }
                if (a.hr != nil || a.mps != nil), b.alert == nil { bad.append("\(p.title): \(a.name ?? "") lost its target") }
                if b.alert != nil { alerts += 1 }
                if #available(iOS 18.0, *), b.displayName != nil { named += 1 }
            }
            if WatchWorkouts.plan(it).id != pl.id { bad.append("\(p.title): id changes") }
            do { let back = try WorkoutPlan(from: pl.dataRepresentation); if back != pl { bad.append("\(p.title): changed after saving") } } catch { bad.append("\(p.title): can't be saved: \(error)") }
        }
        return "CHECK all=\(fx.all.count) custom=\(custom) steps=\(steps) named=\(named) alerts=\(alerts) bad=\(bad.count) \(bad.prefix(12).joined(separator: "; "))"
    }

    func run(_ items: [WatchItem]) async -> String {
        let r = await WatchWorkouts.sync(items)
        let l = await WorkoutScheduler.shared.scheduledWorkouts
        let names = l.map { s -> String in if case .custom(let c) = s.plan.workout { return "\(s.date.month ?? 0)/\(s.date.day ?? 0) \(s.date.hour ?? -1):\(s.date.minute ?? -1) \(c.displayName ?? "?")" }; return "?" }
        return "SYNC asked=\(items.count) added=\(r.added) removed=\(r.removed) total=\(r.total) held=\(l.count) | \(names.joined(separator: " | "))"
    }

    var body: some View {
        ScrollView { VStack(alignment: .leading, spacing: 10) {
            Text(out).font(.caption).accessibilityIdentifier("out")
            Button("check") { out = check(); print(out) }
            Button("status") { Task { out = "STATUS supported=\(WorkoutScheduler.isSupported) state=\(WatchWorkouts.stateName(await WorkoutScheduler.shared.authorizationState)) max=\(WorkoutScheduler.maxAllowedScheduledWorkoutCount)" } }
            Button("ask") { Task { out = "ASK \(WatchWorkouts.stateName(await WorkoutScheduler.shared.requestAuthorization()))" } }
            Button("sync") { Task { out = await run(week) } }
            Button("changed") { Task { var w = Array(week.dropLast()); w[0].w.name = "Moved run"; out = await run(w) } }
            Button("clear") { Task { await WorkoutScheduler.shared.removeAllWorkouts(); out = "CLEAR left=\(await WorkoutScheduler.shared.scheduledWorkouts.count)" } }
            Button("time") { Task { var t: [String] = []; for (i, it) in week.enumerated() { let a = Date(); await WorkoutScheduler.shared.schedule(WatchWorkouts.plan(it), at: WatchWorkouts.when(it)!); t.append("\(fx.pick[i].kind ?? "") \(Int(Date().timeIntervalSince(a) * 1000))ms"); print("TIME " + t.last!) }
                await WorkoutScheduler.shared.removeAllWorkouts(); out = "TIME " + t.joined(separator: ", ") } }
            ForEach(week.indices, id: \.self) { i in Button("show " + (fx.pick[i].kind ?? "")) { plan = WatchWorkouts.plan(week[i]); DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { show = true } } }
        }.padding() }
        .modifier(Preview(plan: plan, show: $show))
    }
}

struct Preview: ViewModifier {
    var plan: WorkoutPlan?
    @Binding var show: Bool
    func body(content: Content) -> some View { if let plan { content.workoutPreview(plan, isPresented: $show) } else { content } }
}
