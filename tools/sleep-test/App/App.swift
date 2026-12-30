import SwiftUI
import UIKit
import HealthKit

let hs = HKHealthStore()
let sleepT = HKObjectType.categoryType(forIdentifier: .sleepAnalysis)!
let hrvT = HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN)!
let rhrT = HKObjectType.quantityType(forIdentifier: .restingHeartRate)!

// the night that ended yesterday morning, so it's over whatever time the test runs
func at(_ day: Int, _ h: Int, _ m: Int = 0) -> Date {
    let c = Calendar.current
    return c.date(bySettingHour: h, minute: m, second: 0, of: c.date(byAdding: .day, value: day, to: c.startOfDay(for: Date()))!)!
}
func stage(_ v: HKCategoryValueSleepAnalysis, _ a: Date, _ b: Date) -> HKSample { HKCategorySample(type: sleepT, value: v.rawValue, start: a, end: b) }

struct ContentView: View {
    @State private var log = "ready"
    var body: some View {
        VStack(spacing: 30) {
            Button("write") {
                hs.requestAuthorization(toShare: [sleepT, hrvT, rhrT], read: [sleepT, hrvT, rhrT]) { ok, e in
                    let bpm = HKUnit.count().unitDivided(by: .minute())
                    hs.save([stage(.asleepCore, at(-2, 23), at(-1, 2)), stage(.awake, at(-1, 2), at(-1, 2, 30)), stage(.asleepREM, at(-1, 2, 30), at(-1, 6, 30)),
                             HKQuantitySample(type: hrvT, quantity: HKQuantity(unit: .secondUnit(with: .milli), doubleValue: 61.5), start: at(-1, 3), end: at(-1, 3)),
                             HKQuantitySample(type: rhrT, quantity: HKQuantity(unit: bpm, doubleValue: 52), start: at(-1, 5), end: at(-1, 5))]) { ok, e in log = ok ? "written" : "write failed \(String(describing: e))" }
                }
            }
            Button("send") {
                MilesetSleepSync.shared.endpoint = URL(string: "http://127.0.0.1:8899/sync")!
                MilesetSleepSync.shared.set(token: "tok1")
                MilesetSleepSync.shared.sync { log = "sent login=\(MilesetSleepSync.token() ?? "none")" }
            }
            Button("again") { MilesetSleepSync.shared.sync { log = "again done" } }
            // written while the app is off the screen: the watch itself has to notice
            Button("later") {
                log = "armed"
                let task = UIApplication.shared.beginBackgroundTask(withName: "later")
                DispatchQueue.main.asyncAfter(deadline: .now() + 8) {
                    hs.save(stage(.asleepCore, at(-1, 13), at(-1, 13, 20))) { _, _ in DispatchQueue.main.asyncAfter(deadline: .now() + 12) { UIApplication.shared.endBackgroundTask(task) } }
                }
            }
            Button("logout") { MilesetSleepSync.shared.clear(); MilesetSleepSync.shared.sync { log = "out login=\(MilesetSleepSync.token() ?? "none")" } }
            Text(log).accessibilityIdentifier("log")
        }.font(.title)
    }
}
@main struct SleepTestApp: App { var body: some Scene { WindowGroup { ContentView() } } }
