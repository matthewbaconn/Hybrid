import XCTest
// Opens the iPhone app with a made-up member who has an update to hear about, and goes through the pop-up by hand.
final class PopUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app"), out = ProcessInfo.processInfo.environment["OUT"] ?? "/tmp/update-pop"
    func shot(_ n: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "\(out)-\(n).png")) }
    func see(_ label: String, _ why: String) { let ok = app.buttons[label].firstMatch.waitForExistence(timeout: 8); print("RESULT \(ok ? "ok" : "FAIL") \(why)"); XCTAssertTrue(ok, why) }
    func gone(_ why: String) { sleep(1); let ok = !app.buttons["Next"].exists && !app.buttons["Done"].exists; print("RESULT \(ok ? "ok" : "FAIL") \(why)"); XCTAssertTrue(ok, why) }
    func test_pop() {
        continueAfterFailure = true; app.launch()
        let up = app.buttons["Next"].waitForExistence(timeout: 60); print("RESULT \(up ? "ok" : "FAIL") the pop-up opens"); if !up { shot("none"); try? app.debugDescription.write(toFile: "\(out)-none.txt", atomically: true, encoding: .utf8); return XCTFail("no pop-up") }
        sleep(1); shot("1"); app.buttons["Next"].tap(); sleep(1); shot("2")
        let more = app.buttons.matching(NSPredicate(format: "label CONTAINS 'smaller update'")).firstMatch; XCTAssertTrue(more.exists); more.tap(); sleep(1); shot("smaller")
        see("Back", "smaller updates open"); app.buttons["Back"].tap(); see("Next", "back to the same picture")
        let w = app.coordinate(withNormalizedOffset: .zero), f = app.frame.size
        w.withOffset(CGVector(dx: f.width * 0.8, dy: f.height * 0.4)).press(forDuration: 0.05, thenDragTo: w.withOffset(CGVector(dx: f.width * 0.2, dy: f.height * 0.4)))
        see("Done", "a swipe goes to the last picture"); sleep(1); shot("3"); app.buttons["Done"].tap(); gone("Done closes it"); shot("after")
        app.terminate(); app.launch(); sleep(12); gone("it doesn't come back on the next open")
    }
}
