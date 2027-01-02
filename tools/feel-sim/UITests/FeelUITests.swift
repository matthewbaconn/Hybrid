import XCTest
// Real finger swipes on the iPhone app. The page (inject.mjs) opens each scene and says "ready <n> <x> <y>"; this does the gesture.
final class FeelUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
    func at(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
    func drag(_ x: Double, _ y: Double, _ x1: Double, _ y1: Double, _ v: CGFloat, hold: TimeInterval = 0.05) {
        at(x, y).press(forDuration: 0.05, thenDragTo: at(x1, y1), withVelocity: XCUIGestureVelocity(v), thenHoldForDuration: hold) }
    func ready(_ n: Int) -> (Double, Double) {
        let e = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", "ready \(n) ")).firstMatch
        guard e.waitForExistence(timeout: 40) else { print("RESULT scene \(n) never came up"); return (0, 0) }
        let p = e.label.split(separator: " ").compactMap { Double($0) }; print("RESULT \(e.label)"); return (p[1], p[2])
    }
    func test_feel() {
        app.launch(); let f = app.frame.size, w = Double(f.width), h = Double(f.height); print("RESULT screen \(w)x\(h)")
        _ = ready(1); drag(4, h * 0.6, w * 0.72, h * 0.6, 260)          // Profile back to Activities
        _ = ready(2); drag(4, h * 0.6, w * 0.72, h * 0.6, 260)          // strength workout back to Activities
        _ = ready(3); drag(4, h * 0.6, 90, h * 0.6, 120, hold: 0.4)     // a little way, then let go: it goes back
        _ = ready(4); for _ in 0..<2 { drag(w / 2, h * 0.8, w / 2, h * 0.3, 2400, hold: 0.5); sleep(1) }   // Share: up through the pictures, quickly (a slow start never lifted the old sheet)
        let s = ready(5); drag(w / 2, s.1, w / 2, h * 0.9, 600)         // Share: down closes
        _ = ready(6); drag(w / 2, h * 0.8, w / 2, h * 0.5, 500)         // Share, Stats
        _ = ready(7); sleep(3)                                          // Progress rings
        _ = ready(8); drag(w / 2, h * 0.35, w / 2, h * 0.72, 400)       // pull to refresh
        let k = ready(9); at(k.0, k.1).tap(); sleep(3)                  // the keyboard
        _ = ready(10); sleep(2)
    }
}
