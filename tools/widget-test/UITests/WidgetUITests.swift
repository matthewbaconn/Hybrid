import XCTest

/// Puts the real widget on the simulator's Home Screen and takes pictures of it, light and dark. See README.md.
final class WidgetUITests: XCTestCase {
    let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    let mileset = XCUIApplication(bundleIdentifier: "com.milesetapp.app")

    override func setUp() { continueAfterFailure = true }

    func shot(_ name: String) {
        let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a)
    }
    func say(_ s: String) { print("RESULT " + s) }
    func home() { XCUIDevice.shared.press(.home); sleep(2) }

    func openApp(_ why: String) {
        mileset.terminate(); mileset.launch(); sleep(9)
        for _ in 0..<3 {   // Apple's own pop-ups
            let b = board.alerts.buttons.element(boundBy: 0); if b.exists { b.tap(); sleep(1) } else { break }
        }
        shot("app-" + why); home(); sleep(4)
    }

    @discardableResult func addWidget(_ swipes: Int) -> Bool {
        let spot = board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62)); spot.press(forDuration: 2.5); sleep(1)
        let edit = board.buttons["Edit"]; if edit.waitForExistence(timeout: 4) { edit.tap(); sleep(1) }
        let add = board.buttons["Add Widget"]; guard add.waitForExistence(timeout: 5) else { say("no Add Widget menu"); print(board.debugDescription.prefix(6000)); shot("stuck-menu"); return false }
        add.tap(); sleep(3)
        let find = board.searchFields.firstMatch; guard find.waitForExistence(timeout: 8) else { say("no gallery"); shot("stuck-gallery"); return false }
        find.tap(); find.typeText("Mileset"); sleep(3); shot("gallery-search")
        let hit = board.collectionViews.cells.matching(NSPredicate(format: "label CONTAINS 'Mileset'")).firstMatch
        let any = hit.exists ? hit : board.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH 'Mileset' AND elementType != %d", XCUIElement.ElementType.icon.rawValue)).firstMatch
        guard any.waitForExistence(timeout: 5) else { say("Mileset not in the gallery"); print(board.debugDescription.prefix(9000)); return false }
        any.tap(); sleep(3)
        for _ in 0..<swipes { board.swipeLeft(); sleep(1) }
        shot("gallery-\(swipes)")
        let put = board.buttons.matching(NSPredicate(format: "label CONTAINS 'Add Widget'")).firstMatch
        guard put.waitForExistence(timeout: 5) else { say("no Add button"); print(board.debugDescription.prefix(9000)); return false }
        put.tap(); sleep(2); home(); home(); return true
    }

    func both(_ name: String) {
        XCUIDevice.shared.appearance = .light; sleep(3); shot(name + "-light")
        XCUIDevice.shared.appearance = .dark; sleep(3); shot(name + "-dark")
    }

    func testWidget() {
        XCUIDevice.shared.appearance = .dark
        openApp("work")
        let ok = addWidget(0) && addWidget(1); say("placed \(ok)"); XCTAssertTrue(ok)
        both("work")
        let w = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'calories left'"))
        say("texts on the Home Screen: " + w.allElementsBoundByIndex.prefix(8).map { $0.label }.joined(separator: " | "))
        // a tap on the calories opens Food, with the app closed and with it open
        for closed in [true, false] {
            if closed { mileset.terminate() }
            home(); let food = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'calories left of'")).firstMatch
            if food.exists { food.tap(); sleep(closed ? 9 : 4); shot("tap-food-" + (closed ? "closed" : "open")); say("tap food: app in front \(mileset.state == .runningForeground)") } else { say("no food half to tap") }
        }
        home()
        for s in ["next1", "next2", "next3"] { openApp(s); both(s) }
    }
}
