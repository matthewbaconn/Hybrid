import XCTest

final class WatchUITests: XCTestCase {
    let app = XCUIApplication()
    func shot(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    func tap(_ b: String, _ starts: String, _ wait: TimeInterval = 30) -> String {
        let t = app.staticTexts["out"], before = t.label
        app.buttons[b].tap()
        let p = NSPredicate(format: "label BEGINSWITH %@ AND label != %@", starts, before)
        _ = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: p, object: t)], timeout: wait)
        print("RESULT \(b): \(t.label)"); return t.label
    }

    func testA_Watch() {
        continueAfterFailure = true
        app.launch()
        let check = tap("check", "CHECK", 40); XCTAssertTrue(check.contains("bad=0"), check)
        let st = tap("status", "STATUS")
        XCTAssertTrue(st.contains("supported=true"), st)
        app.buttons["ask"].tap(); sleep(3); shot("ask")
        print("RESULT dialog: \(XCUIApplication(bundleIdentifier: "com.apple.springboard").debugDescription.contains("Alert") )")
        for a in [XCUIApplication(bundleIdentifier: "com.apple.springboard"), app] {
            for n in ["Allow", "OK", "Turn On", "Continue"] where a.buttons[n].exists { print("RESULT tapped \(n)"); a.buttons[n].tap(); sleep(2); break }
        }
        shot("asked"); print("RESULT after ask: \(app.staticTexts["out"].label)"); _ = tap("status", "STATUS")
        _ = tap("time", "TIME", 240)
        let one = tap("sync", "SYNC", 150); XCTAssertTrue(one.contains("removed=0"), one)
        _ = tap("status", "STATUS")
        let two = tap("sync", "SYNC", 150); XCTAssertTrue(two.contains("added=0 removed=0"), "a second sync adds nothing: " + two)
        let three = tap("changed", "SYNC", 150); XCTAssertTrue(three.contains("added=1 removed=2"), "a changed run is swapped and a finished one comes off: " + three)
        _ = tap("clear", "CLEAR")
        _ = tap("status", "STATUS"); _ = tap("sync", "SYNC", 150)
    }

    func testB_Previews() {
        continueAfterFailure = true
        app.launch()
        for b in app.buttons.allElementsBoundByIndex.map({ $0.label }).filter({ $0.hasPrefix("show ") }) {
            app.launch(); app.buttons[b].tap(); sleep(5); shot("preview-" + b.dropFirst(5))
            print("RESULT preview \(b): \(app.staticTexts.allElementsBoundByIndex.prefix(40).map { $0.label }.joined(separator: " / "))")
        }
    }
}
