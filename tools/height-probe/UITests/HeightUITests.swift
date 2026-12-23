import XCTest

final class HeightUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
    let which = ProcessInfo.processInfo.environment["WHICH"] ?? "x"
    var n = 0
    func shot(_ name: String) { n += 1; let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = String(format: "%@-%02d-%@", which, n, name); a.lifetime = .keepAlways; add(a) }
    func ev() -> String { let e = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'ev:'")).firstMatch; return e.exists ? e.label : "no line" }
    func at(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y < 0 ? app.frame.height + y : y)) }
    func step(_ name: String, _ c: XCUICoordinate, wait: UInt32 = 2) { c.tap(); sleep(wait); shot(name); print("RESULT \(which) \(name): \(ev())") }
    func start() { continueAfterFailure = true; app.launch(); for _ in 0..<30 { if ev().contains("ready") { break }; sleep(1) }; sleep(1); print("RESULT \(which) start: \(ev()) \(app.frame)") }
    let doneX: CGFloat = 362, cancelX: CGFloat = 45

    func testHeight() {
        start(); let new = which == "after", mid = new ? at(201, -210) : at(201, -92), hdr: CGFloat = new ? -370 : -157
        step("opened", at(150, 252), wait: 1); sleep(2); shot("opened-3s")
        step("tapped", mid); step("tapped-again", mid)
        if !new { step("menu-pick", at(201, -300)); step("tapped-third", mid) }
        mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 0, dy: -80))); sleep(2); shot("dragged"); print("RESULT \(which) dragged: \(ev())")
        step("done", at(doneX, hdr))
        if new { step("opened-again", at(150, 252)); mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 0, dy: 90))); sleep(1); shot("turned-back"); step("cancel", at(cancelX, hdr)) }
    }
    func testBirthday() {
        start(); step("bday-opened", at(150, 303), wait: 1); sleep(2); shot("bday-opened-3s")
        step("bday-tapped", at(150, -110)); step("bday-tapped-again", at(150, -110)); step("bday-done", at(doneX, -157))
    }
}
