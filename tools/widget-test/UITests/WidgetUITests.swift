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
        shot("app-" + why); home(); home(); sleep(3)
    }

    @discardableResult func addWidget(_ swipes: Int) -> Bool {
        let edit = board.buttons["Edit"]
        for y in [0.7, 0.62, 0.8, 0.55] where !edit.exists {   // an empty spot on the first page
            home(); board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: y)).press(forDuration: 2.5); if edit.waitForExistence(timeout: 4) { break }
        }
        if edit.exists { edit.tap(); sleep(1) }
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

    // run.sh runs these one at a time and takes the light and dark pictures of the Home Screen in between
    func test1_place() {
        openApp("work"); let ok = addWidget(1) && addWidget(0); say("placed \(ok)"); XCTAssertTrue(ok)
        let w = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'calories left'"))
        say("texts on the Home Screen: " + w.allElementsBoundByIndex.prefix(8).map { $0.label }.joined(separator: " | "))
    }
    func test2_nextState() { openApp("next") }

    /// A tap on the calories opens Food, with the app closed and with it open.
    func test4_tap() {
        openApp("tap")
        for closed in [true, false] {
            if closed { mileset.terminate() }
            home(); let food = board.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'calories left of'")).firstMatch
            if !food.isHittable { board.swipeLeft(); sleep(2) }
            if food.isHittable { food.tap(); sleep(closed ? 9 : 4); shot("tap-food-" + (closed ? "closed" : "open")) }
            let title = mileset.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS 'and what'")).firstMatch.waitForExistence(timeout: 6)
            say("tap on the calories, app \(closed ? "closed" : "open"): Food opened \(title)"); XCTAssertTrue(title)
        }
        home()
    }

    /// Home Screen looks an iPhone owner can pick (Edit > Customize): LOOK is Dark, Clear or Tinted.
    func test5_look() {
        let look = ProcessInfo.processInfo.environment["LOOK"] ?? "Dark"
        home(); board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.8)).press(forDuration: 2.5); sleep(1)
        if board.buttons["Edit"].waitForExistence(timeout: 4) { board.buttons["Edit"].tap(); sleep(1) }
        let cu = board.buttons["Customize"]; guard cu.waitForExistence(timeout: 5) else { say("no Customize"); print(board.debugDescription.prefix(6000)); return }
        cu.tap(); sleep(2)
        let b = board.descendants(matching: .any).matching(NSPredicate(format: "label == %@", look)).firstMatch
        if b.waitForExistence(timeout: 4) { b.tap(); sleep(3); shot("look-" + look) } else { say("no look " + look); print(board.debugDescription.prefix(9000)) }
        home(); home()
    }

    /// The Lock Screen's own editor. Best effort: not every simulator has it.
    func test6_lock() {
        home(); XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(2); XCUIDevice.shared.press(.home); sleep(2); shot("lock-0")
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.55)).press(forDuration: 2.5); sleep(3); shot("lock-1")
        let cu = board.buttons["Customize"]; guard cu.waitForExistence(timeout: 5) else { say("no lock editor"); print(board.debugDescription.prefix(7000)); return }
        cu.tap(); sleep(3); shot("lock-2"); let ls = board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Lock Screen' OR label CONTAINS 'Customize Lock Screen'")).firstMatch; if ls.exists { ls.tap(); sleep(3) }
        shot("lock-3"); board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.79)).tap(); sleep(3); shot("lock-4")
        for _ in 0..<4 { let m = board.descendants(matching: .any).matching(NSPredicate(format: "label == 'Mileset'")).firstMatch; if m.exists && m.isHittable { m.tap(); break }; board.swipeUp(); sleep(1) }
        sleep(2); shot("lock-5")
        for x in [0.61, 0.28] { board.coordinate(withNormalizedOffset: CGVector(dx: x, dy: 0.74)).tap(); sleep(2) }   // the workout, then the calories
        shot("lock-6"); board.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.483)).tap(); sleep(2); board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.12)).tap(); sleep(1)
        let d = board.buttons["Done"]; if d.exists { d.tap(); sleep(3) }; shot("lock-7")
        board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(2)
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(3); XCUIDevice.shared.press(.home); sleep(2); shot("lock-8")
    }
}
