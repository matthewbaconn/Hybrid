import Foundation
import UIKit
import Capacitor
import HealthKit
import CoreLocation

@objc(MilesetHealthKitPlugin)
public class MilesetHealthKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetHealthKitPlugin"
    public let jsName = "MilesetHealthKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestNutritionWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncData", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveMeal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enableBackgroundDelivery", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disconnect", returnType: CAPPluginReturnPromise)
    ]

    private lazy var healthStore: HKHealthStore? = HKHealthStore.isHealthDataAvailable() ? HKHealthStore() : nil
    private var observerQuery: HKObserverQuery?

    private var readTypes: Set<HKObjectType> {
        var set = Set<HKObjectType>()
        set.insert(HKObjectType.workoutType())
        let qIds: [HKQuantityTypeIdentifier] = [
            .distanceWalkingRunning, .distanceCycling, .distanceSwimming,
            .heartRate, .activeEnergyBurned, .stepCount,
            .restingHeartRate, .heartRateVariabilitySDNN
        ]
        for id in qIds {
            if let q = HKObjectType.quantityType(forIdentifier: id) { set.insert(q) }
        }
        if let sleep = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            set.insert(sleep)
        }
        set.insert(HKSeriesType.workoutRoute())   // Dec 21: the route, for the colored map. iOS asks for it on its own line.
        return set
    }

    private var workoutWriteTypes: Set<HKSampleType> {
        var set = Set<HKSampleType>()
        set.insert(HKObjectType.workoutType())
        if let dist = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) { set.insert(dist) }
        if let kcal = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) { set.insert(kcal) }
        return set
    }

    private var nutritionWriteTypes: Set<HKSampleType> {
        var set = Set<HKSampleType>()
        let ids: [HKQuantityTypeIdentifier] = [
            .dietaryEnergyConsumed, .dietaryProtein, .dietaryCarbohydrates, .dietaryFatTotal
        ]
        for id in ids {
            if let q = HKObjectType.quantityType(forIdentifier: id) { set.insert(q) }
        }
        return set
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.reject("Apple Health is not available on this device.")
            return
        }
        store.requestAuthorization(toShare: workoutWriteTypes, read: readTypes) { ok, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve(["granted": ok])
        }
    }

    @objc func requestNutritionWrite(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.reject("Apple Health is not available on this device.")
            return
        }
        store.requestAuthorization(toShare: nutritionWriteTypes, read: Set<HKObjectType>()) { ok, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            call.resolve(["granted": ok])
        }
    }

    // Dec 11: the background watch is set up again every time the app starts. iOS can relaunch the app in the background
    // when a new workout lands in Apple Health, but only an observer registered at launch hears it; before, the observer
    // lived only until the app closed, so a finished workout waited until the member opened Mileset.
    private static let bgKey = "mileset.healthkit.background"

    override public func load() {
        if UserDefaults.standard.bool(forKey: MilesetHealthKitPlugin.bgKey) {
            startWorkoutWatch(nil)
        }
    }

    @objc func enableBackgroundDelivery(_ call: CAPPluginCall) {
        guard healthStore != nil else {
            call.resolve(["enabled": false])
            return
        }
        UserDefaults.standard.set(true, forKey: MilesetHealthKitPlugin.bgKey)
        startWorkoutWatch(call)
    }

    private func startWorkoutWatch(_ call: CAPPluginCall?) {
        guard let store = healthStore else {
            call?.resolve(["enabled": false])
            return
        }
        let wType = HKObjectType.workoutType()
        if let existing = observerQuery {
            store.stop(existing)
            observerQuery = nil
        }
        let query = HKObserverQuery(sampleType: wType, predicate: nil) { [weak self] _, completionHandler, error in
            guard error == nil, let self = self else {
                completionHandler()
                return
            }
            // keep the app awake long enough for the page to send the new workout to Mileset (iOS allows about 30 seconds)
            DispatchQueue.main.async {
                var task: UIBackgroundTaskIdentifier = .invalid
                task = UIApplication.shared.beginBackgroundTask(withName: "MilesetWorkoutSync") {
                    if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid }
                }
                let ts = ISO8601DateFormatter().string(from: Date())
                self.notifyListeners("healthKitWorkoutUpdate", data: ["timestamp": ts], retainUntilConsumed: true)
                DispatchQueue.main.asyncAfter(deadline: .now() + 25) {
                    if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid }
                    completionHandler()
                }
            }
        }
        observerQuery = query
        store.execute(query)
        store.enableBackgroundDelivery(for: wType, frequency: .immediate) { ok, error in
            if let error = error {
                call?.reject(error.localizedDescription)
                return
            }
            call?.resolve(["enabled": ok])
        }
    }

    @objc func disconnect(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.resolve(["disconnected": true])
            return
        }
        if let existing = observerQuery {
            store.stop(existing)
            observerQuery = nil
        }
        UserDefaults.standard.set(false, forKey: MilesetHealthKitPlugin.bgKey)
        store.disableAllBackgroundDelivery { _, _ in
            call.resolve(["disconnected": true])
        }
    }

    // MARK: - Workout route (Dec 21)
    // The points Apple Watch (or another app) saved with a workout, as [lat, lon, seconds moving, metres, metres up, bpm], thinned
    // to 500. nil when there is no route, the member didn't allow it (iOS doesn't say which), or it takes over 8 seconds: the
    // workout itself is always sent, and a route that was missed is tried again on the next sync. Completion runs exactly once.

    private func workoutRoute(_ w: HKWorkout, store: HKHealthStore, completion done: @escaping ([[Any]]?) -> Void) {
        let once = NSLock()
        var answered = false
        let completion: ([[Any]]?) -> Void = { points in
            once.lock()
            let first = !answered
            answered = true
            once.unlock()
            if first { done(points) }
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + 8) { completion(nil) }
        let pred = HKQuery.predicateForObjects(from: w)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let q = HKSampleQuery(sampleType: HKSeriesType.workoutRoute(), predicate: pred, limit: 20, sortDescriptors: [sort]) { [weak self] _, results, _ in
            let routes = (results as? [HKWorkoutRoute]) ?? []
            guard let self = self, !routes.isEmpty else {
                completion(nil)
                return
            }
            self.locations(of: routes, store: store, found: []) { locs in
                let good = locs
                    .filter { $0.horizontalAccuracy >= 0 && $0.horizontalAccuracy <= 50 }
                    .sorted { $0.timestamp < $1.timestamp }
                guard good.count >= 10 else {
                    completion(nil)
                    return
                }
                self.heartRates(w, store: store) { beats in
                    completion(self.routePoints(good, beats: beats, workout: w))
                }
            }
        }
        store.execute(q)
    }

    // A paused workout can hold several routes: read them one after the other.
    private func locations(of routes: [HKWorkoutRoute], store: HKHealthStore, found: [CLLocation], completion: @escaping ([CLLocation]) -> Void) {
        guard let route = routes.first else {
            completion(found)
            return
        }
        var all = found
        var finished = false
        let q = HKWorkoutRouteQuery(route: route) { [weak self] _, batch, done, error in
            if finished { return }
            if let batch = batch { all.append(contentsOf: batch) }
            guard done || error != nil else { return }
            finished = true
            guard let self = self else {
                completion(all)
                return
            }
            self.locations(of: Array(routes.dropFirst()), store: store, found: all, completion: completion)
        }
        store.execute(q)
    }

    private func heartRates(_ w: HKWorkout, store: HKHealthStore, completion: @escaping ([(Date, Double)]) -> Void) {
        guard let type = HKQuantityType.quantityType(forIdentifier: .heartRate) else {
            completion([])
            return
        }
        let pred = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let q = HKSampleQuery(sampleType: type, predicate: pred, limit: 20000, sortDescriptors: [sort]) { _, results, _ in
            let bpm = HKUnit.count().unitDivided(by: .minute())
            let beats = ((results as? [HKQuantitySample]) ?? []).map { ($0.startDate, $0.quantity.doubleValue(for: bpm)) }
            completion(beats)
        }
        store.execute(q)
    }

    // Heart rate through a workout as at most 240 averages, each covering the same number of seconds. A stretch with no reading is null.
    private func heartLine(_ beats: [(Date, Double)], workout: HKWorkout) -> (Int, [Any])? {
        let total = workout.endDate.timeIntervalSince(workout.startDate)
        guard beats.count >= 8, total >= 120, total <= 86400 else { return nil }
        let step = max(10, Int((total / 240).rounded(.up)))
        var sums = [Double](repeating: 0, count: 240)
        var counts = [Int](repeating: 0, count: 240)
        for b in beats {
            let i = Int(b.0.timeIntervalSince(workout.startDate)) / step
            guard i >= 0, i < 240 else { continue }
            sums[i] += b.1
            counts[i] += 1
        }
        guard let last = counts.lastIndex(where: { $0 > 0 }) else { return nil }
        let line: [Any] = (0...last).map { counts[$0] > 0 ? Int(round(sums[$0] / Double(counts[$0]))) as Any : NSNull() as Any }
        return (step, line)
    }

    private func routePoints(_ locs: [CLLocation], beats: [(Date, Double)], workout: HKWorkout) -> [[Any]] {
        // stretches the member paused, so standing at a light with the watch paused isn't slow running
        var pauses: [(Date, Date)] = []
        var pausedAt: Date?
        for e in (workout.workoutEvents ?? []).sorted(by: { $0.dateInterval.start < $1.dateInterval.start }) {
            if e.type == .pause || e.type == .motionPaused {
                if pausedAt == nil { pausedAt = e.dateInterval.start }
            } else if e.type == .resume || e.type == .motionResumed, let from = pausedAt {
                pauses.append((from, e.dateInterval.start))
                pausedAt = nil
            }
        }
        func moving(_ at: Date) -> Double {
            var t = at.timeIntervalSince(workout.startDate)
            for p in pauses where p.0 < at { t -= min(at, p.1).timeIntervalSince(p.0) }
            return max(0, t)
        }
        func r(_ v: Double, _ k: Double) -> Double { return (v * k).rounded() / k }

        let step = max(1.0, Double(locs.count - 1) / 499.0)
        var out: [[Any]] = []
        var metres = 0.0
        var next = 0.0
        var b = 0
        for (i, l) in locs.enumerated() {
            if i > 0 { metres += l.distance(from: locs[i - 1]) }
            guard Double(i) >= next || i == locs.count - 1 else { continue }
            next += step
            // the last heart rate read at or before this point, if it's under a minute old
            while b + 1 < beats.count && beats[b + 1].0 <= l.timestamp { b += 1 }
            var hr: Any = NSNull()
            if b < beats.count, abs(l.timestamp.timeIntervalSince(beats[b].0)) <= 60 { hr = Int(beats[b].1.rounded()) }
            let up: Any = l.verticalAccuracy > 0 ? (r(l.altitude, 10) as Any) : (NSNull() as Any)
            let lat: Double = r(l.coordinate.latitude, 100000)
            let lon: Double = r(l.coordinate.longitude, 100000)
            let secs: Int = Int(moving(l.timestamp).rounded())
            let point: [Any] = [lat, lon, secs, Int(metres.rounded()), up, hr]
            out.append(point)
        }
        return out
    }

    @objc func syncData(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.reject("Apple Health is not available on this device.")
            return
        }
        let days = max(1, min(90, call.getInt("days") ?? 14))
        let now = Date()
        let start = Calendar.current.date(byAdding: .day, value: -days, to: now) ?? now.addingTimeInterval(-Double(days) * 86400)
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime]
        iso.timeZone = TimeZone.current   // Dec 22: with the phone's own offset ("...-05:00"), not UTC; the server also reads the older UTC form
        // routes already sent from this phone, so each one travels once
        let skipRoutes = Set((call.getArray("skipRoutes") as? [String] ?? []).map { $0.uppercased() })

        let group = DispatchGroup()
        var workoutsOut: [[String: Any]] = []
        var sleepOut: [[String: Any]] = []
        var hrvOut: [[String: Any]] = []
        var rhrOut: [[String: Any]] = []
        var dailyMap: [String: [String: Any]] = [:]
        let lock = NSLock()

        let pred = HKQuery.predicateForSamples(withStart: start, end: now, options: .strictStartDate)

        // 1. Workouts + avg/max HR + distance + active energy
        group.enter()
        let wSort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
        let wQuery = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: pred, limit: 150, sortDescriptors: [wSort]) { [weak self] _, results, _ in
            let workouts = (results as? [HKWorkout]) ?? []
            let hrGroup = DispatchGroup()
            for (index, w) in workouts.enumerated() {
                // newest first; at most 40 routes a sync keeps the upload well under the server's limit
                let wantsRoute = index < 40 && !skipRoutes.contains(w.uuid.uuidString.uppercased())
                var row: [String: Any] = [
                    "uuid": w.uuid.uuidString,
                    "type": self?.mapWorkoutType(w.workoutActivityType) ?? "Workout",
                    "start": iso.string(from: w.startDate),
                    "end": iso.string(from: w.endDate),
                    "duration": "\(max(1, Int(round(w.duration / 60.0)))) min",
                    "source": w.sourceRevision.source.name,
                    "source_id": w.sourceRevision.source.bundleIdentifier   // which app wrote it: a Strava or Oura one can never be shared with friends
                ]
                if let dist = w.totalDistance?.doubleValue(for: .meter()), dist > 0 {
                    row["distance"] = "\(Int(round(dist))) m"
                }
                if let energy = self?.workoutEnergyKcal(w), energy > 0 {
                    row["energy"] = "\(Int(round(energy))) kcal"
                }
                // Dec 22, full workout details: what the watch saved with the workout itself, under the same permission
                if let up = w.metadata?[HKMetadataKeyElevationAscended] as? HKQuantity, up.is(compatibleWith: .meter()) {
                    row["up"] = round(up.doubleValue(for: .meter()) * 10) / 10
                }
                if let pool = w.metadata?[HKMetadataKeyLapLength] as? HKQuantity, pool.is(compatibleWith: .meter()) {
                    row["pool"] = round(pool.doubleValue(for: .meter()) * 100) / 100
                }
                if let dev = w.device?.name ?? w.device?.model { row["dev"] = dev }
                if let hrType = HKQuantityType.quantityType(forIdentifier: .heartRate) {
                    hrGroup.enter()
                    let hrPred = HKQuery.predicateForSamples(withStart: w.startDate, end: w.endDate, options: .strictStartDate)
                    let hrQ = HKStatisticsQuery(quantityType: hrType, quantitySamplePredicate: hrPred, options: [.discreteAverage, .discreteMax]) { _, stats, _ in
                        let bpm = HKUnit.count().unitDivided(by: .minute())
                        if let avg = stats?.averageQuantity()?.doubleValue(for: bpm), avg >= 30 {
                            row["hr"] = Int(round(avg))
                        }
                        if let mx = stats?.maximumQuantity()?.doubleValue(for: bpm), mx >= 30 {
                            row["max_hr"] = Int(round(mx))
                        }
                        let send = {
                            lock.lock()
                            workoutsOut.append(row)
                            lock.unlock()
                            hrGroup.leave()
                        }
                        let finish: ([[Any]]?) -> Void = { route in
                            if let route = route { row["route"] = route }
                            // no route (strength, HYROX, a pool, a treadmill): the newest 15 send their heart rate over time instead
                            guard route == nil, index < 15, let self = self else {
                                send()
                                return
                            }
                            self.heartRates(w, store: store) { beats in
                                if let line = self.heartLine(beats, workout: w) {
                                    row["hs"] = line.0
                                    row["hrs"] = line.1
                                }
                                send()
                            }
                        }
                        if wantsRoute, let self = self {
                            self.workoutRoute(w, store: store, completion: finish)
                        } else {
                            finish(nil)
                        }
                    }
                    store.execute(hrQ)
                } else {
                    lock.lock()
                    workoutsOut.append(row)
                    lock.unlock()
                }
            }
            hrGroup.notify(queue: .global()) { group.leave() }
        }
        store.execute(wQuery)

        // 2. Sleep stages
        if let sleepType = HKCategoryType.categoryType(forIdentifier: .sleepAnalysis) {
            group.enter()
            let sQuery = HKSampleQuery(sampleType: sleepType, predicate: pred, limit: 1200, sortDescriptors: nil) { [weak self] _, results, _ in
                let samples = (results as? [HKCategorySample]) ?? []
                let rows: [[String: Any]] = samples.map { s in
                    [
                        "uuid": s.uuid.uuidString,
                        "start": iso.string(from: s.startDate),
                        "end": iso.string(from: s.endDate),
                        "value": self?.mapSleepStage(s.value) ?? "asleep",
                        "source": s.sourceRevision.source.name
                    ]
                }
                lock.lock()
                sleepOut = rows
                lock.unlock()
                group.leave()
            }
            store.execute(sQuery)
        }

        // 3. HRV (SDNN ms) & RHR (bpm)
        if let hrvType = HKQuantityType.quantityType(forIdentifier: .heartRateVariabilitySDNN) {
            group.enter()
            let q = HKSampleQuery(sampleType: hrvType, predicate: pred, limit: 400, sortDescriptors: nil) { _, results, _ in
                let unit = HKUnit.secondUnit(with: .milli)
                let rows: [[String: Any]] = ((results as? [HKQuantitySample]) ?? []).map { s in
                    [
                        "uuid": s.uuid.uuidString,
                        "date": iso.string(from: s.startDate),
                        "value": round(s.quantity.doubleValue(for: unit) * 10) / 10,
                        "source": s.sourceRevision.source.name
                    ]
                }
                lock.lock()
                hrvOut = rows
                lock.unlock()
                group.leave()
            }
            store.execute(q)
        }
        if let rhrType = HKQuantityType.quantityType(forIdentifier: .restingHeartRate) {
            group.enter()
            let q = HKSampleQuery(sampleType: rhrType, predicate: pred, limit: 200, sortDescriptors: nil) { _, results, _ in
                let unit = HKUnit.count().unitDivided(by: .minute())
                let rows: [[String: Any]] = ((results as? [HKQuantitySample]) ?? []).map { s in
                    [
                        "uuid": s.uuid.uuidString,
                        "date": iso.string(from: s.startDate),
                        "value": Int(round(s.quantity.doubleValue(for: unit))),
                        "source": s.sourceRevision.source.name
                    ]
                }
                lock.lock()
                rhrOut = rows
                lock.unlock()
                group.leave()
            }
            store.execute(q)
        }

        // 4. Daily steps & active energy burned (deduplicated across Watch + iPhone via HKStatisticsCollectionQuery)
        let cal = Calendar.current
        let anchor = cal.startOfDay(for: now)
        let dayFmt = DateFormatter()
        dayFmt.dateFormat = "yyyy-MM-dd"
        dayFmt.timeZone = TimeZone.current

        for (id, unit, key) in [
            (HKQuantityTypeIdentifier.stepCount, HKUnit.count(), "steps"),
            (HKQuantityTypeIdentifier.activeEnergyBurned, HKUnit.kilocalorie(), "active_cal")
        ] {
            if let qType = HKQuantityType.quantityType(forIdentifier: id) {
                group.enter()
                let cq = HKStatisticsCollectionQuery(
                    quantityType: qType,
                    quantitySamplePredicate: nil,
                    options: .cumulativeSum,
                    anchorDate: anchor,
                    intervalComponents: DateComponents(day: 1)
                )
                cq.initialResultsHandler = { _, collection, _ in
                    collection?.enumerateStatistics(from: start, to: now) { stats, _ in
                        guard let val = stats.sumQuantity()?.doubleValue(for: unit), val >= 0 else { return }
                        let dayKey = dayFmt.string(from: stats.startDate)
                        lock.lock()
                        var entry = dailyMap[dayKey] ?? ["date": dayKey]
                        entry[key] = Int(round(val))
                        dailyMap[dayKey] = entry
                        lock.unlock()
                    }
                    group.leave()
                }
                store.execute(cq)
            }
        }

        group.notify(queue: .main) {
            let daysArr = dailyMap.values.sorted { ($0["date"] as? String ?? "") < ($1["date"] as? String ?? "") }
            call.resolve([
                "tz": TimeZone.current.identifier,
                "workouts": workoutsOut,
                "sleep": sleepOut,
                "hrv": hrvOut,
                "rhr": rhrOut,
                "days": daysArr
            ])
        }
    }

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.reject("Apple Health is not available on this device.")
            return
        }
        let typeStr = (call.getString("type") ?? "run").lowercased()
        let minutes = max(1.0, call.getDouble("minutes") ?? 30.0)
        let miles = max(0.0, call.getDouble("miles") ?? 0.0)
        let kcal = max(0.0, call.getDouble("cal") ?? 0.0)
        let startMs = call.getDouble("startMs")
        let start = startMs != nil ? Date(timeIntervalSince1970: startMs! / 1000.0) : Date().addingTimeInterval(-minutes * 60.0)
        let end = start.addingTimeInterval(minutes * 60.0)

        let actType: HKWorkoutActivityType =
            typeStr.contains("run") ? .running :
            (typeStr.contains("bike") || typeStr.contains("cycl") || typeStr.contains("ride")) ? .cycling :
            typeStr.contains("swim") ? .swimming :
            (typeStr.contains("walk") || typeStr.contains("hike")) ? .walking :
            (typeStr.contains("lift") || typeStr.contains("strength")) ? .traditionalStrengthTraining : .mixedCardio

        let distQ = miles > 0 ? HKQuantity(unit: .mile(), doubleValue: miles) : nil
        let energyQ = kcal > 0 ? HKQuantity(unit: .kilocalorie(), doubleValue: kcal) : nil

        if #available(iOS 17.0, *) {
            let cfg = HKWorkoutConfiguration()
            cfg.activityType = actType
            let builder = HKWorkoutBuilder(healthStore: store, configuration: cfg, device: .local())
            builder.beginCollection(withStart: start) { ok, err in
                if !ok {
                    call.reject(err?.localizedDescription ?? "Could not start workout save.")
                    return
                }
                var samples: [HKSample] = []
                if let dq = distQ, let dt = HKQuantityType.quantityType(forIdentifier: .distanceWalkingRunning) {
                    samples.append(HKQuantitySample(type: dt, quantity: dq, start: start, end: end))
                }
                if let eq = energyQ, let et = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned) {
                    samples.append(HKQuantitySample(type: et, quantity: eq, start: start, end: end))
                }
                let finish = {
                    builder.endCollection(withEnd: end) { okEnd, errEnd in
                        if !okEnd {
                            call.reject(errEnd?.localizedDescription ?? "Could not finish workout.")
                            return
                        }
                        builder.finishWorkout { workout, errFin in
                            if let errFin = errFin {
                                call.reject(errFin.localizedDescription)
                                return
                            }
                            call.resolve(["saved": true, "uuid": workout?.uuid.uuidString ?? ""])
                        }
                    }
                }
                if samples.isEmpty {
                    finish()
                } else {
                    builder.add(samples) { _, _ in finish() }
                }
            }
        } else {
            let workout = HKWorkout(
                activityType: actType,
                start: start,
                end: end,
                duration: end.timeIntervalSince(start),
                totalEnergyBurned: energyQ,
                totalDistance: distQ,
                metadata: [HKMetadataKeyWasUserEntered: true]
            )
            store.save(workout) { ok, err in
                if !ok {
                    call.reject(err?.localizedDescription ?? "Could not save workout to Apple Health.")
                    return
                }
                call.resolve(["saved": true, "uuid": workout.uuid.uuidString])
            }
        }
    }

    @objc func saveMeal(_ call: CAPPluginCall) {
        guard let store = healthStore else {
            call.reject("Apple Health is not available on this device.")
            return
        }
        let now = Date()
        var samples: [HKQuantitySample] = []
        let items: [(HKQuantityTypeIdentifier, HKUnit, String)] = [
            (.dietaryEnergyConsumed, .kilocalorie(), "cal"),
            (.dietaryProtein, .gram(), "protein"),
            (.dietaryCarbohydrates, .gram(), "carbs"),
            (.dietaryFatTotal, .gram(), "fat")
        ]
        for (id, unit, key) in items {
            if let v = call.getDouble(key), v > 0, let qType = HKQuantityType.quantityType(forIdentifier: id) {
                samples.append(HKQuantitySample(type: qType, quantity: HKQuantity(unit: unit, doubleValue: v), start: now, end: now))
            }
        }
        guard !samples.isEmpty else {
            call.resolve(["saved": false])
            return
        }
        store.save(samples) { ok, err in
            if !ok {
                call.reject(err?.localizedDescription ?? "Could not save meal to Apple Health.")
                return
            }
            call.resolve(["saved": true, "count": samples.count])
        }
    }

    private func workoutEnergyKcal(_ w: HKWorkout) -> Double? {
        if #available(iOS 18.0, *) {
            if let energyType = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned),
               let stat = w.statistics(for: energyType)?.sumQuantity() {
                return stat.doubleValue(for: .kilocalorie())
            }
        }
        return w.totalEnergyBurned?.doubleValue(for: .kilocalorie())
    }

    private func mapWorkoutType(_ t: HKWorkoutActivityType) -> String {
        switch t {
        case .running, .trackAndField: return "Running"
        case .walking, .hiking: return "Walking"
        case .cycling, .handCycling: return "Cycling"
        case .swimming: return "Swimming"
        case .traditionalStrengthTraining, .functionalStrengthTraining, .coreTraining, .highIntensityIntervalTraining, .crossTraining:
            return "TraditionalStrengthTraining"
        // Dec 22: the names the server uses to tell a class, yoga or dancing from a plain "Workout"
        case .rowing: return "Rowing"
        case .yoga: return "Yoga"
        case .pilates: return "Pilates"
        case .elliptical: return "Elliptical"
        case .stairClimbing: return "StairClimbing"
        case .cardioDance, .socialDance: return "Dance"
        default: return "Workout"
        }
    }

    private func mapSleepStage(_ value: Int) -> String {
        if #available(iOS 16.0, *) {
            switch value {
            case HKCategoryValueSleepAnalysis.inBed.rawValue: return "inbed"
            case HKCategoryValueSleepAnalysis.awake.rawValue: return "awake"
            case HKCategoryValueSleepAnalysis.asleepCore.rawValue: return "core"
            case HKCategoryValueSleepAnalysis.asleepDeep.rawValue: return "deep"
            case HKCategoryValueSleepAnalysis.asleepREM.rawValue: return "rem"
            case HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue: return "asleep"
            default: return "asleep"
            }
        } else {
            switch value {
            case HKCategoryValueSleepAnalysis.inBed.rawValue: return "inbed"
            case HKCategoryValueSleepAnalysis.awake.rawValue: return "awake"
            default: return "asleep"
            }
        }
    }
}
