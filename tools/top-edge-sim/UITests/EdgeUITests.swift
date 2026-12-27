import XCTest
// Adds the page open in Safari to the Home Screen, or opens an icon already there. Which icon: TEST_RUNNER_ICON.
final class EdgeUITests: XCTestCase {
    let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard"), safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
    var icon: String { ProcessInfo.processInfo.environment["ICON"] ?? "Mileset" }
    func tap(_ app: XCUIApplication, _ names: [String], _ wait: TimeInterval = 8) -> Bool {
        let end = Date().addingTimeInterval(wait)
        repeat { for n in names { for q in [app.buttons[n], app.cells[n], app.menuItems[n], app.staticTexts[n]] where q.firstMatch.exists && q.firstMatch.isHittable { q.firstMatch.tap(); print("RESULT tapped \(n)"); return true } }; usleep(300_000) } while Date() < end
        print("RESULT no \(names)\nTREE \(app.debugDescription)"); return false
    }
    func test1_add() {
        safari.activate(); sleep(4)
        _ = tap(safari, ["Continue", "Not Now", "Close"], 2)
        if !tap(safari, ["ShareButton", "Share"], 3) { XCTAssert(tap(safari, ["MoreMenuButton", "More", "PageFormatMenuButton"])); sleep(1); XCTAssert(tap(safari, ["Share", "ShareButton"])) }
        sleep(3)
        if !tap(safari, ["Add to Home Screen"], 3) { if !tap(safari, ["View More", "More"], 3) { safari.swipeUp() }; sleep(2); if !tap(safari, ["Add to Home Screen"], 3) { safari.swipeUp(); sleep(1); XCTAssert(tap(safari, ["Add to Home Screen"])) } }
        sleep(3); print("TREE add sheet \(safari.debugDescription)")
        if !tap(safari, ["Add"], 5) { XCTAssert(tap(springboard, ["Add"])) }
        sleep(4)
    }
    func test2_open() {
        XCUIDevice.shared.press(.home); sleep(1); XCUIDevice.shared.press(.home); sleep(2)
        let i = springboard.icons[icon].firstMatch
        for _ in 0..<4 where !(i.exists && i.isHittable) { springboard.swipeLeft(); sleep(1) }
        if !i.exists { print("RESULT no icon\nTREE \(springboard.debugDescription)") }
        XCTAssert(i.exists); i.tap(); sleep(5)
    }
}
