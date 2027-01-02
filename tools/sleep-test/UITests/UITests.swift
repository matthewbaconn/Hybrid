import XCTest

final class SleepUITests: XCTestCase {
    func testSleep() {
        continueAfterFailure = false
        let app = XCUIApplication(); app.launch()
        let log = app.staticTexts["log"]
        func wait(_ s: String, _ t: TimeInterval = 25) { let e = expectation(for: NSPredicate(format: "label BEGINSWITH %@", s), evaluatedWith: log); XCTAssertEqual(XCTWaiter.wait(for: [e], timeout: t), .completed, "wanted \(s), got \(log.label)"); print("RESULT ok \(log.label)") }
        app.buttons["write"].tap()
        // Apple's own permission sheet
        let all = ["Turn On All", "Turn All Categories On", "Turn All On"], end = Date().addingTimeInterval(60); var on = false
        while Date() < end && !on { for a in all { for q in [app.staticTexts[a], app.buttons[a], app.cells[a]] where q.exists && q.isHittable && !on { q.tap(); on = true } }; if !on { sleep(1) } }
        if !on { print("TREE " + app.debugDescription) }
        XCTAssertTrue(on, "no permission sheet")
        for _ in 0..<3 { for b in ["Allow", "Next", "Done"] where app.buttons[b].exists && app.buttons[b].isEnabled && app.buttons[b].isHittable { app.buttons[b].tap(); sleep(2); break }; if log.exists && log.isHittable { break } }
        wait("written")
        app.buttons["send"].tap(); wait("sent login=tok1")
        app.buttons["again"].tap(); wait("again done")
        app.buttons["later"].tap(); wait("armed"); XCUIDevice.shared.press(.home); sleep(22); app.activate()
        app.buttons["logout"].tap(); wait("out login=none")
    }
}
