import XCTest

final class Gestures: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func openMileset() -> XCUIApplication {
        let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
        app.launch()
        XCTAssertTrue(app.buttons["Message your coach"].waitForExistence(timeout: 12))
        return app
    }

    private func drag(_ app: XCUIApplication, from: CGVector, to: CGVector) {
        app.coordinate(withNormalizedOffset: from).press(
            forDuration: 0.06,
            thenDragTo: app.coordinate(withNormalizedOffset: to),
            withVelocity: .slow,
            thenHoldForDuration: 0.1
        )
    }

    private func samePosition(_ actual: CGRect, _ expected: CGRect, _ label: String) {
        XCTAssertEqual(actual.minX, expected.minX, accuracy: 1, label)
        XCTAssertEqual(actual.minY, expected.minY, accuracy: 1, label)
        XCTAssertEqual(actual.maxX, expected.maxX, accuracy: 1, label)
        XCTAssertEqual(actual.maxY, expected.maxY, accuracy: 1, label)
    }

    func testTodayScrollKeepsBarsAnchored() {
        let app = openMileset()
        let coach = app.buttons["Message your coach"]
        let activities = app.buttons["Activities"]
        XCTAssertTrue(activities.isHittable)
        let coachFrame = coach.frame
        let activitiesFrame = activities.frame

        drag(app, from: CGVector(dx: 0.8, dy: 0.48), to: CGVector(dx: 0.18, dy: 0.48))
        samePosition(coach.frame, coachFrame, "Coach bar after a horizontal drag")
        samePosition(activities.frame, activitiesFrame, "Tab bar after a horizontal drag")

        let heading = app.staticTexts["Today"].firstMatch
        let before = heading.frame
        drag(app, from: CGVector(dx: 0.7, dy: 0.7), to: CGVector(dx: 0.23, dy: 0.27))
        XCTAssertTrue(!heading.isHittable || abs(heading.frame.minY - before.minY) > 20)
        samePosition(coach.frame, coachFrame, "Coach bar after a diagonal drag")
        samePosition(activities.frame, activitiesFrame, "Tab bar after a diagonal drag")
    }

    func testCoachKeyboardAndNavigation() {
        let app = openMileset()
        app.buttons["Message your coach"].tap()
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8))
        let composer = app.textViews["Message your coach"].firstMatch
        XCTAssertTrue(composer.exists)
        XCTAssertLessThanOrEqual(composer.frame.maxY, keyboard.frame.minY + 1)
        composer.typeText("Layout regression")
        XCTAssertEqual(composer.value as? String, "Layout regression")
        app.buttons["Close"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Message your coach"].waitForExistence(timeout: 5))
        XCTAssertFalse(keyboard.exists)
        app.buttons["Activities"].tap()
        XCTAssertTrue(app.otherElements["Filter activities"].firstMatch.waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Today"].isHittable)
        app.buttons["Today"].tap()
        XCTAssertTrue(app.buttons["Message your coach"].isHittable)
    }
}
