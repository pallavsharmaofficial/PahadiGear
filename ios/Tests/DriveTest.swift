import XCTest

/// Plays the app like a person: start a drive on the built-in map, press the gas, then download another map and drive there.
final class DriveTest: XCTestCase {
    private let app = XCUIApplication()

    private func find(_ t: String) -> XCUIElement {
        app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH[c] %@", t)).firstMatch
    }
    private func press(_ t: String, wait: TimeInterval = 20, hold: TimeInterval = 0) {
        let e = find(t)
        guard e.waitForExistence(timeout: wait) else { print("NOT FOUND \(t)\n" + app.webViews.firstMatch.debugDescription.prefix(6000)); XCTFail("no \(t)"); return }
        let c = e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        if hold > 0 { c.press(forDuration: hold) } else { c.tap() }
        print("PRESSED \(t)")
    }
    private func picture(_ name: String) {
        let q = app.screenshot().image, s = CGSize(width: 640, height: 640 * q.size.height / q.size.width)
        let j = UIGraphicsImageRenderer(size: s, format: { let f = UIGraphicsImageRendererFormat(); f.scale = 1; return f }()).jpegData(withCompressionQuality: 0.6) { _ in q.draw(in: CGRect(origin: .zero, size: s)) }
        let b = Array(j.base64EncodedString()); var i = 0, n = 0
        while i < b.count { print("PIC \(name) \(n) \(String(b[i..<min(i + 900, b.count)]))"); i += 900; n += 1 }
    }

    func testDrive() {
        XCUIDevice.shared.orientation = .landscapeLeft
        app.launch()
        XCTAssert(find("Change place").waitForExistence(timeout: 60)); sleep(3)
        picture("home")
        app.webViews.buttons.matching(NSPredicate(format: "label == 'Drive'")).allElementsBoundByIndex.last?.tap()
        XCTAssert(find("Gas").waitForExistence(timeout: 90)); sleep(12)
        picture("start")
        press("Hand"); press("Gas", hold: 6)
        picture("drive")
    }

    func testDownload() {
        XCUIDevice.shared.orientation = .landscapeLeft
        app.launch()
        XCTAssert(find("Change place").waitForExistence(timeout: 60)); sleep(2)
        press("Change place"); press("Uttar Pradesh"); sleep(2); press("Varanasi"); sleep(4)
        picture("place")
    }
}
