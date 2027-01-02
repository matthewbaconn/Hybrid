import XCTest
// The page (driver.js) asks for a finger movement through server.mjs; this does it with a real touch.
final class LookUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
    func ask(_ p: String) -> [String: Any] { var o: [String: Any] = [:]; let s = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: URL(string: "http://localhost:9912/" + p)!) { d, _, _ in if let d = d { o = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:] }; s.signal() }.resume(); _ = s.wait(timeout: .now() + 20); return o }
    func at(_ x: Double, _ y: Double) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
    func test_look() {
        app.launch(); let end = Date().addingTimeInterval(1500)
        while Date() < end {
            let g = ask("next"); guard let k = g["k"] as? String else { Thread.sleep(forTimeInterval: 0.15); continue }
            if k == "end" { return }
            func d(_ n: String) -> Double { (g[n] as? NSNumber)?.doubleValue ?? 0 }
            switch k {
            case "tap": at(d("x"), d("y")).tap()
            case "hold": at(d("x"), d("y")).press(forDuration: d("s"))
            case "drag": at(d("x"), d("y")).press(forDuration: 0.05, thenDragTo: at(d("x1"), d("y1")), withVelocity: XCUIGestureVelocity(CGFloat(d("v"))), thenHoldForDuration: d("s"))
            default: break
            }
            _ = ask("did")
        }
    }
}
