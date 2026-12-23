import XCTest

final class HeightUITests: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.milesetapp.app")
    var n = 0, tag = ""
    func shot(_ name: String) { n += 1; let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = String(format: "%@-%02d-%@", tag, n, name); a.lifetime = .keepAlways; add(a) }
    func say(_ s: String) { print("RESULT \(tag) \(s)") }
    func el(_ label: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch }
    func starts(_ label: String) -> XCUIElement { app.webViews.descendants(matching: .button).matching(NSPredicate(format: "label BEGINSWITH %@", label)).firstMatch }
    func tree(_ why: String) {
        let t = app.debugDescription.split(separator: "\n").filter { l in ["Picker", "PopUp", "Popover", "Menu", "Collection", "Cell", "DatePicker", " cm", " ft", " in'"].contains { l.contains($0) } }
        say("\(why): \(t.count) lines"); for l in t.prefix(14) { print("TREE \(l.trimmingCharacters(in: .whitespaces).prefix(170))") }
    }
    func about(_ locale: String) {
        continueAfterFailure = true
        app.launchArguments = ["-AppleLanguages", "(\(locale))", "-AppleLocale", locale.replacingOccurrences(of: "-", with: "_")]
        app.launch(); sleep(5); shot("start")
        for _ in 0..<12 {
            if el("A bit about you").exists { break }
            let go = starts("Get started"), c = app.webViews.buttons["Continue"].firstMatch
            if go.exists && !c.exists { go.tap(); sleep(2); continue }
            if c.exists {
                if !c.isEnabled { let r = starts("Run").exists ? starts("Run") : starts("Half"); if r.exists { r.tap(); sleep(1) } }
                c.tap(); sleep(2)
            } else { say("no way on"); print(app.debugDescription.prefix(6000)); break }
        }
        say("about screen: \(el("A bit about you").exists)"); shot("about")
    }
    func height() {
        let row = starts("Height"); say("row before: \(row.label)")
        row.tap(); usleep(700_000); shot("height-0.7s"); sleep(2); shot("height-opened"); tree("height opened")
    }
    func run(_ locale: String) {
        tag = (ProcessInfo.processInfo.environment["WHICH"] ?? "x") + "-" + locale
        about(locale); height()
        let box = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label IN %@", ["Height in centimeters", "Feet"])).firstMatch
        say("box exists \(box.exists) type \(box.elementType.rawValue) value \(String(describing: box.value)) frame \(box.frame)")
        // 1. the way a person does it: tap the box
        box.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(2); shot("box-tapped"); tree("box tapped")
        box.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(2); shot("box-tapped-again"); tree("box tapped again")
        // 2. a slow drag up on it (a wheel turns, a box does not)
        let c = box.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        c.press(forDuration: 0.05, thenDragTo: c.withOffset(CGVector(dx: 0, dy: -75))); sleep(2); shot("dragged"); tree("dragged")
        if app.webViews.buttons["Done"].firstMatch.exists { app.webViews.buttons["Done"].firstMatch.tap(); sleep(1) }
        say("row after Done: \(starts("Height").label)"); shot("done")
        starts("Height").tap(); sleep(2); c.press(forDuration: 0.05, thenDragTo: c.withOffset(CGVector(dx: 0, dy: -75))); sleep(1)
        app.webViews.buttons["Cancel"].firstMatch.tap(); sleep(1); say("row after Cancel: \(starts("Height").label)")
        starts("Birthday").tap(); usleep(700_000); shot("bday-0.7s"); sleep(2); shot("bday-opened"); tree("birthday opened")
        let d = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == 'Birthday'")).allElementsBoundByIndex
        for e in d { say("birthday el type \(e.elementType.rawValue) frame \(e.frame)") }
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0)).withOffset(CGVector(dx: 0, dy: app.frame.height - 125)).tap(); sleep(2); shot("bday-tapped"); tree("birthday tapped")
    }
    func testMetric() { run("en-GB") }
    func testUS() { run("en-US") }
}
