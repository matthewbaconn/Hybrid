import Foundation
import UIKit
import HealthKit
import Security

extension Notification.Name {
    /// New sleep reached Apple Health while Mileset is open: the page does its own sync (MilesetHealthKitPlugin passes it on).
    static let milesetSleepLanded = Notification.Name("milesetSleepLanded")
}

// Build 13 (Dec 28, 2026): last night's sleep reaches Mileset without the member opening the app.
// iOS starts the app in the background when Apple Health gets new sleep. No page is loaded then (a background start has no window),
// so this reads the last two nights and sends them itself, to the same address the page uses. Only for members who connected
// Apple Health and are logged in: the page hands over the login (set), and logging out or disconnecting takes it back (clear).
// What it can't do: read Apple Health while the iPhone is locked (iOS encrypts it), or run after the member swiped Mileset away.
final class MilesetSleepSync {
    static let shared = MilesetSleepSync()

    var endpoint = URL(string: "https://hybrid-api.hybridapp.workers.dev/api/healthkit/sync")!   // the same server as API in index.html (tests/sleep_background.mjs)
    private static let onKey = "mileset.sleep.background"
    private static let sentKey = "mileset.sleep.sent"
    private static let service = "com.milesetapp.app.sleep"

    private let store: HKHealthStore? = HKHealthStore.isHealthDataAvailable() ? HKHealthStore() : nil
    private var observer: HKObserverQuery?
    private var firstCall = true
    private var sending = false      // main thread only, like the three below
    private var again = false
    private var waiting = false      // the phone was locked: try once it's unlocked
    private var finished: [() -> Void] = []

    private init() {
        NotificationCenter.default.addObserver(forName: UIApplication.protectedDataDidBecomeAvailableNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self = self, self.waiting else { return }
            self.sync {}
        }
    }

    // MARK: - On and off

    /// The page: this member has Apple Health connected and is logged in.
    func set(token: String) {
        let changed = Self.token() != token
        guard !changed || Self.save(token) else { return }
        if changed { UserDefaults.standard.removeObject(forKey: Self.sentKey) }
        UserDefaults.standard.set(true, forKey: Self.onKey)
        start()
    }

    /// Logged out, disconnected, or the login ended.
    func clear() {
        UserDefaults.standard.set(false, forKey: Self.onKey)
        UserDefaults.standard.removeObject(forKey: Self.sentKey)
        Self.forget()
        waiting = false
        if let query = observer { store?.stop(query); observer = nil }
        if let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) {
            store?.disableBackgroundDelivery(for: type) { _, _ in }
        }
    }

    /// Every start of the app, also one iOS makes in the background: Apple only delivers to a watch that is set up at launch.
    func start() {
        guard UserDefaults.standard.bool(forKey: Self.onKey) else {
            Self.forget()   // a login kept from before the app was deleted and installed again
            return
        }
        guard observer == nil, let store = store, let type = HKObjectType.categoryType(forIdentifier: .sleepAnalysis) else { return }
        firstCall = true
        let query = HKObserverQuery(sampleType: type, predicate: nil) { [weak self] _, done, error in
            DispatchQueue.main.async {
                guard let self = self, error == nil else { done(); return }
                let first = self.firstCall
                self.firstCall = false
                if UIApplication.shared.applicationState == .background {
                    self.sync(done)
                } else {
                    // open on screen: the page syncs when it opens, so only sleep that lands later needs a nudge
                    if !first { NotificationCenter.default.post(name: .milesetSleepLanded, object: nil) }
                    done()
                }
            }
        }
        observer = query
        store.execute(query)
        store.enableBackgroundDelivery(for: type, frequency: .immediate) { _, _ in }
    }

    // MARK: - Read and send

    /// Always calls done: Apple stops waking an app that doesn't answer three times.
    func sync(_ done: @escaping () -> Void) {
        finished.append(done)
        if sending { again = true; return }
        sending = true
        waiting = false
        var task: UIBackgroundTaskIdentifier = .invalid
        var ended = false
        let end = { [weak self] in   // once, on the main thread
            if ended { return }
            ended = true
            if let self = self {
                self.sending = false
                let answer = self.finished
                self.finished = []
                if self.again { self.again = false; self.sync {} }   // sleep that landed while this one was being sent
                answer.forEach { $0() }
            }
            if task != .invalid { UIApplication.shared.endBackgroundTask(task); task = .invalid }
        }
        task = UIApplication.shared.beginBackgroundTask(withName: "MilesetSleepSync") { end() }
        guard let token = Self.token() else { end(); return }
        read { [weak self] payload, mark, locked in
            DispatchQueue.main.async {
                guard let self = self else { end(); return }
                if locked { self.waiting = true; end(); return }
                guard let payload = payload, mark != UserDefaults.standard.string(forKey: Self.sentKey) else { end(); return }
                self.send(payload, token: token) { status in
                    DispatchQueue.main.async {
                        // the member may have logged out, or someone else logged in, while it was on its way
                        if Self.token() == token {
                            if status == 200 { UserDefaults.standard.set(mark, forKey: Self.sentKey) }
                            if status == 401 { self.clear() }
                        }
                        end()
                    }
                }
            }
        }
    }

    /// Sleep, HRV and resting heart rate since noon two days ago (noon never cuts a night in half), as syncData sends them.
    /// mark changes when the sleep does, so the same night isn't sent again and again.
    private func read(_ completion: @escaping (_ payload: [String: Any]?, _ mark: String, _ locked: Bool) -> Void) {
        guard let store = store else { completion(nil, "", false); return }
        let cal = Calendar.current
        let now = Date()
        let day = cal.date(byAdding: .day, value: -2, to: cal.startOfDay(for: now)) ?? now.addingTimeInterval(-172800)
        let noon = cal.date(bySettingHour: 12, minute: 0, second: 0, of: day) ?? day
        let pred = HKQuery.predicateForSamples(withStart: noon, end: now, options: .strictStartDate)
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime]
        iso.timeZone = TimeZone.current

        let group = DispatchGroup()
        let lock = NSLock()
        var out: [String: [[String: Any]]] = ["sleep": [], "hrv": [], "rhr": []]
        var mark = ""
        var locked = false

        func ask(_ type: HKSampleType?, _ key: String, _ limit: Int, _ row: @escaping (HKSample) -> [String: Any]?) {
            guard let type = type else { return }
            group.enter()
            let newest = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            store.execute(HKSampleQuery(sampleType: type, predicate: pred, limit: limit, sortDescriptors: [newest]) { _, results, error in
                let rows = (results ?? []).compactMap(row)
                lock.lock()
                if let e = error as? HKError, e.code == .errorDatabaseInaccessible { locked = true }
                out[key] = rows
                if key == "sleep", let all = results, !all.isEmpty {
                    let last = all.map { $0.endDate.timeIntervalSince1970 }.max() ?? 0
                    let total = all.reduce(0.0) { $0 + $1.endDate.timeIntervalSince($1.startDate) }
                    mark = "\(all.count)|\(Int(last))|\(Int(total))"
                }
                lock.unlock()
                group.leave()
            })
        }

        ask(HKObjectType.categoryType(forIdentifier: .sleepAnalysis), "sleep", 1200) { s in
            guard let c = s as? HKCategorySample else { return nil }
            return ["uuid": c.uuid.uuidString, "start": iso.string(from: c.startDate), "end": iso.string(from: c.endDate),
                    "value": Self.stage(c.value), "source": c.sourceRevision.source.name]
        }
        let ms = HKUnit.secondUnit(with: .milli)
        ask(HKObjectType.quantityType(forIdentifier: .heartRateVariabilitySDNN), "hrv", 400) { s in
            guard let q = s as? HKQuantitySample else { return nil }
            return ["uuid": q.uuid.uuidString, "date": iso.string(from: q.startDate),
                    "value": round(q.quantity.doubleValue(for: ms) * 10) / 10, "source": q.sourceRevision.source.name]
        }
        let bpm = HKUnit.count().unitDivided(by: .minute())
        ask(HKObjectType.quantityType(forIdentifier: .restingHeartRate), "rhr", 200) { s in
            guard let q = s as? HKQuantitySample else { return nil }
            return ["uuid": q.uuid.uuidString, "date": iso.string(from: q.startDate),
                    "value": Int(round(q.quantity.doubleValue(for: bpm))), "source": q.sourceRevision.source.name]
        }
        group.notify(queue: .global()) {
            if locked || (out["sleep"] ?? []).isEmpty { completion(nil, "", locked); return }
            completion(["tz": TimeZone.current.identifier, "sleep": out["sleep"] ?? [], "hrv": out["hrv"] ?? [], "rhr": out["rhr"] ?? []], mark, false)
        }
    }

    private func send(_ payload: [String: Any], token: String, _ completion: @escaping (Int) -> Void) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else { completion(0); return }
        var req = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        req.setValue("1", forHTTPHeaderField: "X-Mileset-Background")   // nobody opened the app: the server doesn't count it as a visit
        req.httpBody = data
        URLSession.shared.dataTask(with: req) { _, res, _ in completion((res as? HTTPURLResponse)?.statusCode ?? 0) }.resume()
    }

    static func stage(_ value: Int) -> String {
        if #available(iOS 16.0, *) {
            switch value {
            case HKCategoryValueSleepAnalysis.inBed.rawValue: return "inbed"
            case HKCategoryValueSleepAnalysis.awake.rawValue: return "awake"
            case HKCategoryValueSleepAnalysis.asleepCore.rawValue: return "core"
            case HKCategoryValueSleepAnalysis.asleepDeep.rawValue: return "deep"
            case HKCategoryValueSleepAnalysis.asleepREM.rawValue: return "rem"
            default: return "asleep"
            }
        }
        switch value {
        case HKCategoryValueSleepAnalysis.inBed.rawValue: return "inbed"
        case HKCategoryValueSleepAnalysis.awake.rawValue: return "awake"
        default: return "asleep"
        }
    }

    // MARK: - The login, in the iPhone's Keychain: this phone only, never in a backup, readable once the phone was unlocked after a restart

    private static var item: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "session"]
    }

    static func token() -> String? {
        var q = item
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var found: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func save(_ token: String) -> Bool {
        forget()
        var q = item
        q[kSecValueData as String] = Data(token.utf8)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }

    private static func forget() { SecItemDelete(item as CFDictionary) }
}
