// Runs inside the real Mileset app in the iPhone simulator, against Apple's own StoreKit test store (no real money, no Apple ID)
// and the local practice server. It presses the app's own buttons and reads the app's own state.
import XCTest
import StoreKit
import StoreKitTest
import WebKit

@MainActor
final class PayTests: XCTestCase {
    static let base = "http://localhost:8791"
    var store: SKTestSession!, web: WKWebView!, id = ""

    func say(_ ok: Bool, _ m: String) { print("RESULT \(ok ? "ok  " : "FAIL") \(m)"); XCTAssertTrue(ok, m) }
    func find(_ v: UIView) -> WKWebView? { if let w = v as? WKWebView { return w }; for s in v.subviews { if let w = find(s) { return w } }; return nil }
    func window() -> UIWindow? { UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.flatMap { $0.windows }.first { $0.rootViewController != nil } }
    @discardableResult func js(_ s: String) async -> String {
        do { return String(describing: try await web.callAsyncJavaScript("return await window.__x('(async () => {' + s + '})()')", arguments: ["s": s], in: nil, contentWorld: .page) ?? "nil") } catch { return "JS error: \(error)" }
    }
    func wait(_ s: String, _ secs: Double = 20) async -> Bool {
        let end = Date().addingTimeInterval(secs)
        while Date() < end { if await js("try { return (\(s)) ? 'yes' : 'no' } catch(e){ return 'no' }") == "yes" { return true }; try? await Task.sleep(nanoseconds: 400_000_000) }
        return false
    }
    func shot(_ n: String) async {
        try? await Task.sleep(nanoseconds: 900_000_000)
        guard let w = window() else { return }
        let i = UIGraphicsImageRenderer(bounds: w.bounds).image { _ in w.drawHierarchy(in: w.bounds, afterScreenUpdates: true) }
        let a = XCTAttachment(image: i); a.name = n; a.lifetime = .keepAlways; add(a)
    }
    func get(_ p: String) async throws -> [String: Any] {
        let (d, _) = try await URLSession.shared.data(from: URL(string: Self.base + p)!); return try JSONSerialization.jsonObject(with: d) as? [String: Any] ?? [:]
    }
    func paid() async throws -> Int { let j = try await get("/practice/ledger?id=\(id)"); return (j["pays"] as? [[String: Any]] ?? []).reduce(0) { $0 + ($1["amount_cents"] as? Int ?? 0) } }
    func state() async -> String { await js("return JSON.stringify({tier: ent.tier, trial: ent.trial, until: ent.expires_at, paywall: ent.paywall})") }

    override func setUp() async throws {
        continueAfterFailure = true
        store = try SKTestSession(contentsOf: Bundle(for: PayTests.self).url(forResource: "Mileset", withExtension: "storekit")!)
        store.resetToDefaultState(); store.clearTransactions(); store.disableDialogs = true
        for _ in 0..<40 { if let v = window()?.rootViewController?.view, let w = find(v) { web = w; break }; try await Task.sleep(nanoseconds: 500_000_000) }
        XCTAssertNotNil(web); _ = await wait("typeof refreshMe === 'function'", 40)
    }
    func join(founding: Bool = false) async throws {
        _ = try? await get("/practice/newphone"); let j = try await get("/practice/join" + (founding ? "?founding=1" : "")); id = j["id"] as? String ?? ""
        await js("localStorage.clear(); localStorage.setItem('hp-token', '\(j["token"] as? String ?? "")'); setTimeout(() => location.reload(), 50); return 1")
        try await Task.sleep(nanoseconds: 1_500_000_000)
        let ok = await wait("me && me.id === '\(id)' && ent.paywall === true", 40); say(ok, "a \(founding ? "founding" : "new") practice member is signed in: \(await state())")
    }
    func openAndBuy(_ plan: String) async { await js("openPaywall('upgrade'); return 1"); _ = await wait("!!skProd('mileset_yearly') && !!skProd('mileset_monthly')"); await js("skSel = '\(plan)'; renderPaywall(); return 1"); await js("document.querySelector('[data-act=\"skbuy\"]').click(); return 1") }

    func test1_trialThenCancel() async throws {
        store.timeRate = .oneRenewalEveryThirtySeconds
        try await join(); await js("openPaywall('upgrade'); return 1")
        say(await wait("!!skProd('mileset_yearly') && !!skProd('mileset_monthly')"), "the paywall gets both plans from the store: \(await js("return skProducts.map(p => p.id + ' ' + p.displayPrice + ' trial ' + p.introTrialDays + ' ' + p.introEligible).join(' | ')"))")
        say(await wait("/Start 7-day free trial/.test(document.querySelector('[data-act=\"skbuy\"]').textContent)"), "the button says Start 7-day free trial"); await shot("1-paywall")
        await js("skSel = 'mileset_monthly'; renderPaywall(); document.querySelector('[data-act=\"skbuy\"]').click(); return 1")
        say(await wait("ent.tier === 'paid' && ent.trial === true"), "tapping it opens Pro as a trial: \(await state())"); say(try await paid() == 0, "the trial costs $0"); await shot("2-trial-started")
        if let t = store.allTransactions().last { try store.disableAutoRenewForTransaction(identifier: t.identifier) }
        try await Task.sleep(nanoseconds: 40_000_000_000); await js("await refreshMe(); return 1")
        say(await wait("ent.tier === 'free'", 30), "canceled in the trial: Pro ends with it: \(await state())"); say(try await paid() == 0, "and nothing was charged")
        await js("closeMenu(); skProducts = []; skLoad = 'idle'; openPaywall('upgrade'); return 1"); _ = await wait("!!skProd('mileset_yearly')")
        say(await wait("/Subscribe/.test(document.querySelector('[data-act=\"skbuy\"]').textContent)"), "a used trial isn't offered twice: button says \(await js("return document.querySelector('[data-act=\"skbuy\"]').textContent"))"); await shot("3-trial-used")
    }
    func test2_paymentAndRefund() async throws {
        store.timeRate = .oneRenewalEveryThirtySeconds
        try await join(); await openAndBuy("mileset_monthly"); say(await wait("ent.tier === 'paid' && ent.trial === true"), "trial started")
        var n = 0; for _ in 0..<60 { n = try await paid(); if n > 0 { break }; try await Task.sleep(nanoseconds: 1_000_000_000) }
        say(n == 1299, "the trial turned into the first payment, recorded as \(n) cents"); await js("await refreshMe(); return 1"); say(await wait("ent.tier === 'paid' && ent.trial === false"), "Pro goes on as a paid plan: \(await state())"); await shot("4-paid")
        if let t = store.allTransactions().last(where: { $0.state == .purchased }) { try store.disableAutoRenewForTransaction(identifier: t.identifier); try store.refundTransaction(identifier: t.identifier) }
        say(await wait("ent.tier === 'free'", 45), "a refund ends Pro on the phone: \(await state())"); await shot("5-refunded")
    }
    func test3_yearlyRestoreAndProblems() async throws {
        try await join()
        store.failTransactionsEnabled = true; await openAndBuy("mileset_yearly"); try await Task.sleep(nanoseconds: 3_000_000_000)
        say(await wait("ent.tier === 'free' && !skBusy"), "a failed payment opens nothing and the button works again"); await shot("6-failed"); store.failTransactionsEnabled = false
        store.askToBuyEnabled = true; await js("closeMenu(); return 1"); await openAndBuy("mileset_yearly"); try await Task.sleep(nanoseconds: 3_000_000_000)
        say(await wait("ent.tier === 'free' && !skBusy"), "a purchase waiting for a parent's OK opens nothing yet"); await shot("7-pending")
        if let t = store.allTransactions().last { try store.approveAskToBuyTransaction(identifier: t.identifier) }
        say(await wait("ent.tier === 'paid'", 30), "once approved, Pro opens by itself: \(await state())"); print("RESULT note approved purchase recorded as \(try await paid()) cents"); store.askToBuyEnabled = false
        try await get2("/practice/forget"); await js("ent.tier = 'free'; ent.active = false; restoreSubscriptions(); return 1")
        say(await wait("ent.tier === 'paid'", 30), "Restore purchases finds it again: \(await state())"); await shot("8-restored")
    }
    func get2(_ p: String) async throws { _ = try? await get(p + "?id=\(id)") }
    func test5_yearlyTrial() async throws {
        try await join(); await openAndBuy("mileset_yearly")
        say(await wait("ent.tier === 'paid' && ent.trial === true", 30), "the yearly plan starts with its trial too: \(await state())"); say(try await paid() == 0, "and costs $0 on day one")
    }
    func test4_founding() async throws {
        try await join(founding: true); let s = await state(); say(s.contains("\"founding\""), "a founding member with charging on: \(s)")
        await js("openPaywall('upgrade'); return 1"); say(await js("return document.querySelector('.sheet.paywall') ? 'open' : 'closed'") == "closed", "a founding member can't open the paywall"); await shot("9-founding")
        say(store.allTransactions().isEmpty, "and nothing was bought")
    }
}
