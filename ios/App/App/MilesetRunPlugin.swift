import Foundation
import AVFoundation
import Capacitor
import CoreLocation
import UIKit

// A guided run with the phone locked (Jan 1, 2027). iOS pauses the page when the screen locks: the coach went quiet and the distance
// stopped. While a run has GPS on, this keeps location going, keeps the points for the page to count when it's back, and says what
// the page would have said (the next step, "10 seconds", each mile). It only talks while the page can't, and stops with the run.
// The page sends the plan for the voice as clock times each time something changes: index.html, plNat().
@objc(MilesetRunPlugin)
public class MilesetRunPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate, AVSpeechSynthesizerDelegate {
    public let identifier = "MilesetRunPlugin"
    public let jsName = "MilesetRun"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private struct Cue { let at: Double; let say: String; let end: Bool }   // at: ms since 1970, like the page's clock
    private var manager: CLLocationManager?
    private var session: Any?            // CLBackgroundActivitySession, iOS 17 and later
    private var timer: Timer?
    private var cues: [Cue] = []
    private var points: [[Double]] = []  // [ms, lat, lon, accuracy, altitude or -99999]
    private var paused = false, voice = true, began = 0.0
    private var metres = 0.0, unit = 1609.344, split = 0, splitRun = 0.0, run = 0.0, runAt = 0.0
    private var one = "mile", many = "miles", per = "per mile"
    private var last: CLLocation?
    private let talker = AVSpeechSynthesizer()
    private let sound = DispatchQueue(label: "com.mileset.run.sound")   // turning the sound on can take a moment: never on the main thread, and in order
    private var talking = 0              // lines asked for and not finished yet (main thread only)
    private var away: Bool { UIApplication.shared.applicationState == .background }
    private static let longest = 8.0 * 3600 * 1000, most = 20_000

    @objc func sync(_ call: CAPPluginCall) {
        let list = (call.getArray("cues") ?? []).compactMap { $0 as? [String: Any] }.compactMap { c -> Cue? in
            guard let at = (c["at"] as? NSNumber)?.doubleValue, let say = c["say"] as? String else { return nil }
            return Cue(at: at, say: say, end: c["end"] as? Bool ?? false) }
        let o = call.options ?? [:], num = { (k: String, d: Double) in (o[k] as? NSNumber)?.doubleValue ?? d }
        DispatchQueue.main.async {
            self.cues = list.sorted { $0.at < $1.at }
            self.paused = call.getBool("paused") ?? false; self.voice = call.getBool("voice") ?? true
            self.metres = num("metres", 0); self.unit = max(100, num("unit", 1609.344)); self.split = Int(num("split", 0)); self.splitRun = num("splitRun", 0)
            self.run = num("run", 0); self.runAt = num("runAt", Self.now())
            self.one = call.getString("one") ?? "mile"; self.many = call.getString("many") ?? "miles"; self.per = call.getString("per") ?? "per mile"
            if self.paused { self.last = nil }
            if self.manager == nil { self.begin() }
            call.resolve(["on": true])
        }
    }

    @objc func take(_ call: CAPPluginCall) {
        let since = (call.options?["since"] as? NSNumber)?.doubleValue ?? 0
        DispatchQueue.main.async {
            let out = self.points.filter { $0[0] > since }
            self.points.removeAll()
            call.resolve(["points": out, "on": self.manager != nil])
        }
    }

    @objc func stop(_ call: CAPPluginCall) { DispatchQueue.main.async { self.finish(); self.points.removeAll(); call.resolve() } }

    private static func now() -> Double { Date().timeIntervalSince1970 * 1000 }

    private func begin() {
        points.removeAll(); last = nil; began = Self.now(); talker.delegate = self
        let m = CLLocationManager(); manager = m
        m.delegate = self; m.activityType = .fitness; m.desiredAccuracy = kCLLocationAccuracyBest; m.distanceFilter = kCLDistanceFilterNone
        m.pausesLocationUpdatesAutomatically = false
        // the page asks for location itself when GPS is tapped; this starts once the member has said yes (the delegate below is called either way)
        timer = Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.tick() }
    }

    private func finish() {
        timer?.invalidate(); timer = nil; cues = []
        manager?.stopUpdatingLocation(); manager?.allowsBackgroundLocationUpdates = false; manager?.delegate = nil; manager = nil
        if #available(iOS 17.0, *) { (session as? CLBackgroundActivitySession)?.invalidate() }
        session = nil; last = nil
    }

    public func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        guard m === manager, m.authorizationStatus == .authorizedWhenInUse || m.authorizationStatus == .authorizedAlways else { return }
        m.allowsBackgroundLocationUpdates = true; m.showsBackgroundLocationIndicator = true
        if #available(iOS 17.0, *), session == nil { session = CLBackgroundActivitySession() }
        m.startUpdatingLocation()
    }

    // the same rules as the page's plFix(): a rough fix doesn't count, and neither does a jump no runner could make
    public func locationManager(_ m: CLLocationManager, didUpdateLocations all: [CLLocation]) {
        guard !paused else { return }
        for p in all where p.horizontalAccuracy >= 0 && p.horizontalAccuracy <= 35 && p.timestamp.timeIntervalSince1970 * 1000 >= began - 2000 {
            points.append([(p.timestamp.timeIntervalSince1970 * 1000).rounded(), p.coordinate.latitude, p.coordinate.longitude, p.horizontalAccuracy, p.verticalAccuracy > 0 ? p.altitude : -99999])
            if points.count > Self.most { points.removeFirst(points.count - Self.most) }
            if let a = last {
                let d = p.distance(from: a), h = p.timestamp.timeIntervalSince(a.timestamp)
                if d < 322 || (h > 0 && d / h < 6.7) { metres += d; mile() }
            }
            last = p
        }
    }

    public func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}

    private func mile() {
        let n = Int(metres / unit); guard n > split else { return }
        let r = run + (Self.now() - runAt) / 1000, secs = Int(((r - splitRun) / Double(n - split)).rounded())
        split = n; splitRun = r
        say("\(n) \(n == 1 ? one : many). That split, \(secs / 60):\(String(format: "%02d", secs % 60)) \(per).")
    }

    private func tick() {
        let t = Self.now(); if t - began > Self.longest { finish(); return }
        guard !paused else { return }
        while let c = cues.first, c.at <= t {
            cues.removeFirst()
            if t - c.at < 5000 { say(c.say) }   // one that's long past is never said late
            if c.end && away { finish(); return }   // the plan is done: no more location once nobody is looking
        }
    }

    private func say(_ text: String) {
        guard voice, away else { return }   // with the app open the page does the talking
        talking += 1
        sound.async {
            let s = AVAudioSession.sharedInstance()
            try? s.setCategory(.playback, mode: .voicePrompt, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
            try? s.setActive(true)
            DispatchQueue.main.async { let u = AVSpeechUtterance(string: text); u.voice = AVSpeechSynthesisVoice(language: "en-US"); self.talker.speak(u) }
        }
    }

    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { DispatchQueue.main.async { self.quiet() } }
    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { DispatchQueue.main.async { self.quiet() } }

    private func quiet() {   // their music comes back up
        talking = max(0, talking - 1)
        if talking == 0 { sound.async { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }
    }
}
