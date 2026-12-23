import XCTest

final class HeightUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
    var n = 0
    func shot(_ name: String) { n += 1; let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = String(format: "%02d-%@", n, name); a.lifetime = .keepAlways; add(a) }
    func say(_ s: String) { print("RESULT \(s)") }
    func ev() -> String { let e = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'ev:'")).firstMatch; return e.exists ? e.label : "no line" }
    func row(_ l: String) -> XCUIElement { app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", l)).firstMatch }
    func up(_ fromBottom: CGFloat) -> XCUICoordinate { app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: app.frame.width / 2, dy: app.frame.height - fromBottom)) }
    func menu() -> String { "menu items \(app.collectionViews.cells.count) buttons \(app.buttons.count) date pickers \(app.datePickers.count)" }

    func testHeight() {
        continueAfterFailure = true
        app.launch(); let ok = row("Height").waitForExistence(timeout: 60); sleep(1); say("about screen \(ok) \(ev())"); shot("about"); if !ok { return }
        let WHEEL = ProcessInfo.processInfo.environment["WHICH"] == "after"
        // the box or the wheel sits in the lower part of the screen
        row("Height").tap(); usleep(600_000); shot("opened-0.6s"); sleep(2); shot("opened"); say("opened: \(menu()) \(ev())")
        let mid = WHEEL ? up(220) : up(116)
        mid.tap(); sleep(2); shot("tapped"); say("tapped: \(menu()) \(ev())")
        mid.tap(); sleep(2); shot("tapped-again"); say("tapped again: \(menu()) \(ev())")
        mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 0, dy: -80))); sleep(2); shot("dragged"); say("dragged: \(menu()) \(ev())")
        let done = row("Done"); if done.exists { done.tap(); sleep(1) }; shot("done"); say("after Done: \(row("Height").label)")
        if WHEEL { row("Height").tap(); sleep(1); mid.press(forDuration: 0.05, thenDragTo: mid.withOffset(CGVector(dx: 0, dy: 80))); sleep(1); shot("turned-back"); row("Cancel").tap(); sleep(1); say("after Cancel: \(row("Height").label)") }
    }
    func testBirthday() {
        continueAfterFailure = true
        app.launch(); let ok = row("Birthday").waitForExistence(timeout: 60); sleep(1); say("bday about \(ok)"); if !ok { return }
        row("Birthday").tap(); usleep(600_000); shot("bday-opened-0.6s"); sleep(2); shot("bday-opened"); say("bday opened: \(menu()) \(ev())")
        up(116).tap(); sleep(2); shot("bday-tapped"); say("bday tapped: \(menu()) \(ev())")
        up(116).tap(); sleep(2); shot("bday-tapped-again"); say("bday tapped again: \(menu()) \(ev())")
    }
}
