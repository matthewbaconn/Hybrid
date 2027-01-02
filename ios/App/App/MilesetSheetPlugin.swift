import Capacitor
import UIKit

// Apple's own slide-ups for everything you type or scroll in (Boss, Jan 1, 2027: "the slide up and the pop ups are Apple native ones").
// The page builds its sheet as always and keeps it, unseen; it sends what is on it (shMap in index.html) and this draws it with Apple's sheet,
// title bar, rows, text boxes, switches, menus and date wheels in Mileset's colors. Every tap and every letter goes back to the page as
// {k, v}, the page changes its own sheet, and sends the new one. So nothing here knows what a button does. tests/own_sheets.mjs
@objc(MilesetSheetPlugin)
public class MilesetSheetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetSheetPlugin"
    public let jsName = "MilesetSheet"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)
    ]
    private var nav: UINavigationController?
    private var page: FacePage?
    private var turn = 0, waiting: SheetFace?   // the sheet that waits for the last one to be gone, in its newest version
    private weak var going: UINavigationController?   // swiped away, or told to go: still on its way down
    private var held: UINavigationController?, drop: DispatchWorkItem?   // told to go, but the next sheet may take its place

    @objc func show(_ call: CAPPluginCall) {
        guard let face = SheetFace(call.jsObjectRepresentation) else { call.reject("nothing to show"); return }
        DispatchQueue.main.async { self.turn += 1; self.waiting = face; self.present(call, self.turn) }
    }

    private func present(_ call: CAPPluginCall, _ mine: Int, tries: Int = 0) {
        guard mine == turn, let face = waiting else { call.resolve(); return }   // closed again before it was up
        guard let host = bridge?.viewController, host.view.window != nil else { waiting = nil; call.reject("can't show"); return }
        if let nav = held, nav.presentingViewController != nil, !nav.isBeingDismissed { take(nav, face, call); return }
        if let up = host.presentedViewController {
            guard up.isBeingDismissed || up === going, tries < 30 else { waiting = nil; call.reject("can't show"); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { self.present(call, mine, tries: tries + 1) }
            return
        }
        host.view.endEditing(true)
        let page = make(face)
        let nav = UINavigationController(rootViewController: page)
        nav.modalPresentationStyle = .pageSheet
        nav.overrideUserInterfaceStyle = host.traitCollection.userInterfaceStyle
        if let sheet = nav.sheetPresentationController {
            sheet.prefersGrabberVisible = true
            sheet.prefersScrollingExpandsWhenScrolledToEdge = true
        }
        seat(page, in: nav, face)
        waiting = nil
        host.present(nav, animated: true) { call.resolve() }
    }

    // One sheet follows another: it changes into the next one where it is, instead of going down and coming up again with the bare page between them
    private func take(_ nav: UINavigationController, _ face: SheetFace, _ call: CAPPluginCall) {
        drop?.cancel(); drop = nil; held = nil; waiting = nil
        if let over = nav.presentedViewController, !over.isBeingDismissed { over.dismiss(animated: false) }
        nav.view.endEditing(true)
        let page = make(face)
        page.loadViewIfNeeded()
        let swap = { nav.setViewControllers([page], animated: false); self.seat(page, in: nav, face); nav.view.layoutIfNeeded() }
        if UIAccessibility.isReduceMotionEnabled { swap() } else { UIView.transition(with: nav.view, duration: 0.25, options: [.transitionCrossDissolve, .allowUserInteraction], animations: swap) }
        UIAccessibility.post(notification: .screenChanged, argument: nil)
        call.resolve()
    }

    private func seat(_ page: FacePage, in nav: UINavigationController, _ face: SheetFace) {
        nav.isNavigationBarHidden = face.chat || face.menu || face.pay   // the coach has a header of its own, the + and Mileset Pro have none
        nav.presentationController?.delegate = page
        if let m = page as? MenuPage { m.fitSheet(nav) }
        else if let s = page as? SheetPage { s.fitSheet(nav) }
        else if nav.viewIfLoaded?.window != nil, let sheet = nav.sheetPresentationController { sheet.animateChanges { sheet.detents = [.large()] } }   // the coach is the whole screen, which is what a page sheet is
        self.nav = nav
        self.page = page
    }

    private func make(_ face: SheetFace) -> FacePage {
        let page: FacePage = face.chat ? ChatPage(face: face) : face.menu ? MenuPage(face: face) : face.pay ? PayPage(face: face, web: bridge?.webView) : SheetPage(face: face)
        page.tell = { [weak self, weak page] k, v in
            page?.sent += 1
            var d: [String: Any] = ["k": k, "n": page?.sent ?? 0]
            if let v = v { d["v"] = v }
            self?.notifyListeners("ev", data: d)
        }
        page.gone = { [weak self, weak page] in
            guard let self = self, let page = page, self.page === page else { return }
            self.going = self.nav
            self.page = nil
            self.nav = nil
            self.notifyListeners("ev", data: ["k": "close"])
        }
        return page
    }

    @objc func update(_ call: CAPPluginCall) {
        guard let face = SheetFace(call.jsObjectRepresentation) else { call.reject("nothing to show"); return }
        DispatchQueue.main.async {
            if self.waiting != nil { self.waiting = face; call.resolve(); return }
            guard let page = self.page else { call.reject("not up"); return }
            page.take(face)
            call.resolve()
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        let next = call.getBool("next") == true   // next: another sheet is being made right now
        DispatchQueue.main.async {
            let up = self.nav
            self.turn += 1
            self.waiting = nil
            self.nav = nil
            self.page = nil
            guard let up = up, up.presentingViewController != nil, !up.isBeingDismissed else { call.resolve(); return }
            self.drop?.cancel()
            self.held = up
            let go = DispatchWorkItem { [weak self] in
                self?.held = nil; self?.drop = nil
                guard up.presentingViewController != nil, !up.isBeingDismissed else { return }
                self?.going = up
                up.view.endEditing(true)
                if let over = up.presentedViewController, !over.isBeingDismissed { over.dismiss(animated: false) }
                up.dismiss(animated: true)
            }
            if next { self.drop = go; DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: go) } else { go.perform() }
            call.resolve()
        }
    }
}

// a sheet being swiped down is gone for the page when the finger lets go, so what is under it is back by the time it has left
func onLeaving(_ c: UIPresentationController, _ done: @escaping () -> Void) {
    guard let t = c.presentedViewController.transitionCoordinator else { return }
    if t.isInteractive { t.notifyWhenInteractionChanges { if !$0.isCancelled { done() } } } else { done() }
}

protocol FacePage: UIViewController, UIAdaptivePresentationControllerDelegate {
    var tell: ((String, String?) -> Void)? { get set }
    var gone: (() -> Void)? { get set }
    var sent: Int { get set }
    func take(_ face: SheetFace)
}

// ---- what the page sends ----
struct SheetItem: Equatable {
    let k: String, t: String, on: Bool, off: Bool
    var ph = "", s = "", c = ""   // c: the color of a day's dot, "r,g,b"
    init(_ k: String, _ t: String, off: Bool = false) { self.k = k; self.t = t; on = false; self.off = off }
    init?(_ o: JSObject) {
        guard let k = o["k"] as? String, let t = o["t"] as? String else { return nil }
        self.k = k; self.t = t; on = o["on"] as? Bool ?? false; off = o["off"] as? Bool ?? false
        ph = o["ph"] as? String ?? ""; s = o["s"] as? String ?? ""; c = o["c"] as? String ?? ""
    }
}
struct SheetRow: Equatable {
    // tap, field, search, area, seg, menu, date, switch, pic, say, busy, big, cols and trio (an exercise with its sets and reps), ord (dragged into order), wheel (a wheel for each of lines), chips, grid (days to tap, seven to a line)
    let id: String, kind: String, k: String, t: String, s: String, v: String, u: String, ph: String, num: String, icon: String, src: String, o: String
    let min: String, max: String, mode: String
    let d: String, pre: String, face: String, pic: String, tick: String, fold: String, mail: String   // pages (MilesetPagesPlugin.swift): the line under a box, what stands before it, a picture or letters, a list's tick, a question that opens
    let off: Bool, red: Bool, link: Bool, on: Bool, fill: Bool, chev: Bool, bold: Bool, tint: Bool, plain: Bool, good: Bool, ring: Bool, sec: Bool, wide: Bool
    let items: [SheetItem], lines: [SheetItem]   // lines: what a coach card lists, k at the left
    init?(_ o: JSObject) {
        guard let id = o["id"] as? String, let kind = o["kind"] as? String else { return nil }
        func s(_ n: String) -> String { o[n] as? String ?? "" }
        func b(_ n: String) -> Bool { o[n] as? Bool ?? false }
        self.id = id; self.kind = kind; k = s("k"); t = s("t"); self.s = s("s"); v = s("v"); u = s("u"); ph = s("ph"); num = s("num"); icon = s("icon"); src = s("src"); self.o = s("o")
        min = s("min"); max = s("max"); mode = s("mode")
        d = s("d"); pre = s("pre"); face = s("face"); pic = s("pic"); tick = s("tick"); fold = s("fold"); mail = s("mail")
        off = b("off"); red = b("red"); link = b("link"); on = b("on"); fill = b("fill"); chev = b("chev"); bold = b("bold"); tint = b("tint"); plain = b("plain"); good = b("good"); ring = b("ring"); sec = b("sec"); wide = b("wide")
        func list(_ n: String) -> [SheetItem] { (o[n] as? [JSValue] ?? []).compactMap { ($0 as? JSObject).flatMap { SheetItem($0) } } }
        items = list("items"); lines = list("lines")
    }
}
struct SheetPart: Equatable {
    let id: String, head: String, side: String, lead: String, foot: String, plain: Bool, rows: [SheetRow]
    init?(_ o: JSObject) {
        guard let id = o["id"] as? String else { return nil }
        self.id = id; head = o["head"] as? String ?? ""; side = o["side"] as? String ?? ""; lead = o["lead"] as? String ?? ""; foot = o["foot"] as? String ?? ""; plain = o["plain"] as? Bool ?? false
        rows = (o["rows"] as? [JSValue] ?? []).compactMap { ($0 as? JSObject).flatMap { SheetRow($0) } }
    }
}
struct SheetButton: Equatable {
    let k: String, t: String, off: Bool, strong: Bool
    init?(_ o: JSObject?) {
        guard let o = o, let k = o["k"] as? String, let t = o["t"] as? String else { return nil }
        self.k = k; self.t = t; off = o["off"] as? Bool ?? false; strong = o["strong"] as? Bool ?? false
    }
}
struct SheetFace {
    let flash: String, n: Int
    let menu: Bool   // the + (MilesetMenuPage.swift)
    let pay: Bool, over: String, all: SheetPart?, back: SheetButton?, sum: String, sumb: String, foot: String, links: [SheetItem]   // Mileset Pro (MilesetPayPage.swift)
    let chat: Bool, busy: Bool, logo: String, err: String, input: SheetRow?   // the coach (MilesetChatPage.swift)
    let at: String   // the row it opens at
    let title: String, sub: String, left: SheetButton?, right: SheetButton?, full: Bool, view: String, focus: String, names: [String], parts: [SheetPart]
    init?(_ o: JSObject) {
        guard let title = o["title"] as? String else { return nil }
        self.title = title; sub = o["sub"] as? String ?? ""
        left = SheetButton(o["left"] as? JSObject); right = SheetButton(o["right"] as? JSObject)
        menu = o["menu"] as? Bool ?? false
        pay = o["pay"] as? Bool ?? false; over = o["over"] as? String ?? ""; all = (o["all"] as? JSObject).flatMap { SheetPart($0) }; back = SheetButton(o["back"] as? JSObject)
        sum = o["sum"] as? String ?? ""; sumb = o["sumb"] as? String ?? ""; foot = o["foot"] as? String ?? ""; links = (o["links"] as? [JSValue] ?? []).compactMap { ($0 as? JSObject).flatMap { SheetItem($0) } }
        chat = o["chat"] as? Bool ?? false; busy = o["busy"] as? Bool ?? false; logo = o["logo"] as? String ?? ""; err = o["err"] as? String ?? ""
        input = (o["input"] as? JSObject).flatMap { SheetRow($0) }
        at = o["at"] as? String ?? ""
        flash = o["flash"] as? String ?? ""; n = (o["n"] as? NSNumber)?.intValue ?? 0
        full = o["full"] as? Bool ?? false; view = o["view"] as? String ?? ""; focus = o["focus"] as? String ?? ""; names = (o["names"] as? [JSValue] ?? []).compactMap { $0 as? String }
        parts = (o["parts"] as? [JSValue] ?? []).compactMap { ($0 as? JSObject).flatMap { SheetPart($0) } }.filter { !$0.rows.isEmpty || !$0.foot.isEmpty || !$0.head.isEmpty }
        var seen = Set<String>()   // Apple's list stops the app on a name used twice, so such a page is refused and the web one shows
        for id in parts.flatMap({ $0.rows.map { $0.id } }) where !seen.insert(id).inserted { return nil }
        guard Set(parts.map { $0.id }).count == parts.count else { return nil }
    }
}

extension UIColor {
    // a slide-up is a step lighter than a page in dark, as in Apple's own apps
    static func step(_ light: (CGFloat, CGFloat, CGFloat), _ page: (CGFloat, CGFloat, CGFloat), _ over: (CGFloat, CGFloat, CGFloat)) -> UIColor {
        UIColor { t in
            let c = t.userInterfaceStyle != .dark ? light : t.userInterfaceLevel == .base ? page : over
            return UIColor(red: c.0 / 255, green: c.1 / 255, blue: c.2 / 255, alpha: 1)
        }
    }
    static func mile(_ light: (CGFloat, CGFloat, CGFloat), _ dark: (CGFloat, CGFloat, CGFloat)) -> UIColor {
        UIColor { t in
            let c = t.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: c.0 / 255, green: c.1 / 255, blue: c.2 / 255, alpha: 1)
        }
    }
    static let mPage = step((246, 242, 235), (7, 8, 11), (20, 21, 26))    // --bg, and --surface in a dark slide-up
    static let mCard = step((255, 255, 255), (20, 21, 26), (32, 33, 39))    // --surface, and --sunk in a dark slide-up
    static let mDown = step((239, 234, 226), (32, 33, 39), (45, 46, 54))    // a row under the finger
    static let mInk = mile((9, 10, 13), (246, 242, 235))      // --ink
    static let mSoft = mile((94, 89, 82), (185, 179, 170))    // --muted
    static let mLink = mile((168, 31, 35), (240, 78, 83))     // --accent-2
    static let mRed = mile((168, 31, 35), (168, 31, 35))      // --accent
}

extension UIViewController {
    // the title bar: nothing behind it at the top, and rows that go under it fade out as in Apple's own apps, never cut in half
    func softBar() {
        let top = UINavigationBarAppearance(), on = UINavigationBarAppearance()
        top.configureWithTransparentBackground()
        on.configureWithDefaultBackground()
        for b in [top, on] { b.shadowColor = .clear; b.titleTextAttributes = [.foregroundColor: UIColor.mInk]; b.largeTitleTextAttributes = [.foregroundColor: UIColor.mInk] }
        if #available(iOS 26.0, *) { navigationItem.standardAppearance = top } else { on.backgroundColor = UIColor.mPage.withAlphaComponent(0.72); navigationItem.standardAppearance = on }
        navigationItem.scrollEdgeAppearance = top
    }
    // the page's short message, which would otherwise show behind the sheet
    func flash(_ text: String, over low: CGFloat = 0) {
        guard let over = navigationController?.view else { return }
        let l = UILabel(), box = UIView()
        l.text = text; l.font = .preferredFont(forTextStyle: .subheadline); l.textColor = .mPage; l.numberOfLines = 0; l.textAlignment = .center
        box.backgroundColor = .mInk; box.layer.cornerRadius = 20; box.layer.cornerCurve = .continuous; box.alpha = 0
        for v in [box, l] { v.translatesAutoresizingMaskIntoConstraints = false }
        box.addSubview(l); over.addSubview(box)
        NSLayoutConstraint.activate([l.topAnchor.constraint(equalTo: box.topAnchor, constant: 11), l.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -11), l.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 18), l.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -18),
                                     box.centerXAnchor.constraint(equalTo: over.centerXAnchor), box.widthAnchor.constraint(lessThanOrEqualTo: over.widthAnchor, constant: -40), box.bottomAnchor.constraint(equalTo: over.keyboardLayoutGuide.topAnchor, constant: -16 - low)])
        UIAccessibility.post(notification: .announcement, argument: text)
        UIView.animate(withDuration: 0.2) { box.alpha = 1 }
        UIView.animate(withDuration: 0.25, delay: 3, options: []) { box.alpha = 0 } completion: { _ in box.removeFromSuperview() }
    }
}

// ---- the sheet ----
final class SheetPage: UITableViewController, UIAdaptivePresentationControllerDelegate, FacePage {
    private var face: SheetFace
    private var rows: [String: SheetRow] = [:]
    private var data: SheetData!
    private var fit: CGFloat = 360
    private var focused = ""
    var sent = 0   // how many taps and letters went to the page; its answer says how many it had seen (face.n)
    var tell: ((String, String?) -> Void)?
    var gone: (() -> Void)?

    private let page: Bool   // a page in Apple's navigation, not a slide-up
    var low: CGFloat = 0 { didSet { if low != oldValue { viewIfLoaded?.setNeedsLayout() } } }   // the room Mileset's own bar takes at the bottom

    init(face: SheetFace, page: Bool = false) {
        self.face = face
        self.page = page
        super.init(style: .insetGrouped)
    }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.backgroundColor = .mPage
        tableView.keyboardDismissMode = .interactive
        tableView.separatorColor = UIColor.mSoft.withAlphaComponent(0.25)
        if #available(iOS 15.0, *) { tableView.sectionHeaderTopPadding = 8 }
        for (name, kind) in [("tap", UITableViewCell.self), ("bare", UITableViewCell.self), ("field", FieldCell.self), ("search", SearchCell.self), ("cols", ColsCell.self), ("trio", TrioCell.self), ("area", AreaCell.self), ("seg", SegCell.self), ("menu", MenuCell.self), ("date", DateCell.self),
                             ("switch", SwitchCell.self), ("text", TextCell.self), ("pic", PicCell.self), ("big", BigCell.self), ("wheel", WheelCell.self), ("chips", ChipsCell.self), ("grid", GridCell.self), ("chart", ChartCell.self), ("time", TimeCell.self), ("slide", SlideCell.self), ("mark", MarkCell.self)] as [(String, UITableViewCell.Type)] {
            tableView.register(kind, forCellReuseIdentifier: name)
        }
        data = SheetData(tableView: tableView) { [weak self] table, at, id in self?.cell(table, at, id) ?? UITableViewCell() }
        data.defaultRowAnimation = .fade
        data.moved = { [weak self] a, b in self?.tell?("move", "\(a),\(b)") }
        if #available(iOS 26.0, *) { tableView.topEdgeEffect.style = .soft }   // rows melt away under the title instead of being cut
        softBar()
        navigationItem.largeTitleDisplayMode = page ? .always : .never
        take(face, first: true)
    }

    func take(_ next: SheetFace) { take(next, first: false) }
    private func take(_ next: SheetFace, first: Bool) {
        let was = face, turned = !first && was.view != next.view
        face = next
        loadViewIfNeeded()
        guard data != nil else { return }
        dress()
        let old = rows
        rows = Dictionary(uniqueKeysWithValues: next.parts.flatMap { $0.rows }.map { ($0.id, $0) })
        var shot = NSDiffableDataSourceSnapshot<String, String>()
        for p in next.parts { shot.appendSections([p.id]); shot.appendItems(p.rows.map { $0.id }, toSection: p.id) }
        data.parts = next.parts
        let order = next.parts.contains { $0.rows.first?.kind == "ord" }
        if tableView.isEditing != order { tableView.setEditing(order, animated: !first) }
        let same = !first && was.parts.map { $0.id } == next.parts.map { $0.id } && was.parts.map { $0.rows.map { $0.id } } == next.parts.map { $0.rows.map { $0.id } }
        if same {
            // the same rows: only what changed, in place, so the box being typed in keeps its keyboard
            var taller = false
            for at in tableView.indexPathsForVisibleRows ?? [] {
                guard let id = data.itemIdentifier(for: at), let row = rows[id], let was = old[id], was != row, let cell = tableView.cellForRow(at: at) else { continue }
                dress(cell, row)
                if was.t.count != row.t.count || was.s.count != row.s.count || was.d != row.d { taller = true }
            }
            if taller { UIView.performWithoutAnimation { tableView.beginUpdates(); tableView.endUpdates() } }   // words that take more lines get the room
            let words = zip(was.parts, next.parts).filter { $0.foot != $1.foot || $0.head != $1.head || $0.side != $1.side || $0.lead != $1.lead }.map { $1.id }
            // a row that is ready just under the edge has no place on screen yet, but would keep what it said
            let seen = Set((tableView.indexPathsForVisibleRows ?? []).compactMap { data.itemIdentifier(for: $0) })
            let under = shot.itemIdentifiers.filter { !seen.contains($0) && old[$0] != rows[$0] }
            if !words.isEmpty { shot.reloadSections(words) }
            if !under.isEmpty { shot.reconfigureItems(under) }
            if !words.isEmpty || !under.isEmpty { data.apply(shot, animatingDifferences: false) }
        } else {
            let changed = shot.itemIdentifiers.filter { old[$0] != nil && old[$0] != rows[$0] && old[$0]?.kind == rows[$0]?.kind }
            let swapped = shot.itemIdentifiers.filter { old[$0] != nil && old[$0]?.kind != rows[$0]?.kind }
            if !changed.isEmpty { shot.reconfigureItems(changed) }
            if !swapped.isEmpty { shot.reloadItems(swapped) }
            let ids = shot.itemIdentifiers, kept = ids.filter { old[$0] != nil }.count, other = turned || kept * 2 < max(ids.count, old.count)   // mostly new rows: they come in on their own, not through the old ones
            let calm = first || UIAccessibility.isReduceMotionEnabled
            data.apply(shot, animatingDifferences: !calm && !other)
            if other, !calm, viewIfLoaded?.window != nil { tableView.alpha = 0; UIView.animate(withDuration: 0.22, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) { self.tableView.alpha = 1 } }
            if turned { tableView.setContentOffset(CGPoint(x: 0, y: -tableView.adjustedContentInset.top), animated: false); focused = "" }
        }
        if turned || was.full != next.full { navigationController.map { fitSheet($0) } }
        if turned { UIAccessibility.post(notification: .screenChanged, argument: nil) }
        if viewIfLoaded?.window != nil { focus() }
        if !next.flash.isEmpty, next.flash != was.flash { flash(next.flash, over: page ? max(0, low - (view.window?.safeAreaInsets.bottom ?? 0)) : 0) }
        view.setNeedsLayout()
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        guard !placed, !face.at.isEmpty, let at = data.indexPath(for: face.at) else { return }
        placed = true
        tableView.layoutIfNeeded()
        tableView.scrollToRow(at: at, at: .middle, animated: false)
    }
    private var placed = false
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        focus()
    }
    private func focus() {   // the box the page would put the cursor in, once per screen
        guard !face.focus.isEmpty, focused != face.focus, let id = rows.first(where: { $0.key == face.focus || $0.value.lines.contains { $0.k == face.focus } })?.key, let at = data.indexPath(for: id) else { return }
        focused = face.focus
        if tableView.cellForRow(at: at) == nil { tableView.scrollToRow(at: at, at: .middle, animated: false); tableView.layoutIfNeeded() }
        (tableView.cellForRow(at: at) as? Typed)?.type(face.focus)
    }

    // ---- title bar ----
    private func dress() {
        if face.sub.isEmpty { navigationItem.titleView = nil; navigationItem.title = face.title } else {
            let t = UILabel(), s = UILabel()
            t.text = face.title; t.font = .preferredFont(forTextStyle: .headline); t.textColor = .mInk
            s.text = face.sub; s.font = .preferredFont(forTextStyle: .caption1); s.textColor = .mSoft
            for l in [t, s] { l.adjustsFontForContentSizeCategory = true; l.maximumContentSizeCategory = .extraExtraLarge; l.textAlignment = .center }
            let v = UIStackView(arrangedSubviews: [t, s])
            v.axis = .vertical; v.alignment = .center; v.isAccessibilityElement = true; v.accessibilityLabel = face.title + ", " + face.sub; v.accessibilityTraits = .header
            navigationItem.titleView = v
        }
        if !page { navigationItem.leftBarButtonItem = face.left.map { button($0) } }   // a page has Apple's own Back
        navigationItem.rightBarButtonItem = face.right.map { button($0) }
    }
    private func button(_ b: SheetButton) -> UIBarButtonItem {
        let act = UIAction { [weak self] _ in self?.view.endEditing(true); self?.tell?(b.k, nil) }
        let item = b.t == "x" ? UIBarButtonItem(systemItem: .close, primaryAction: act) : UIBarButtonItem(title: b.t, primaryAction: act)
        if b.strong { item.style = .done }
        if b.strong, #available(iOS 26.0, *) { item.tintColor = .mRed } else { item.tintColor = b.strong ? .mLink : .mInk }   // a filled button is one red everywhere; as plain words (before iOS 26) it takes the readable one
        item.isEnabled = !b.off
        return item
    }

    override func tableView(_ t: UITableView, editingStyleForRowAt at: IndexPath) -> UITableViewCell.EditingStyle { .none }
    override func tableView(_ t: UITableView, shouldIndentWhileEditingRowAt at: IndexPath) -> Bool { false }
    override func tableView(_ t: UITableView, targetIndexPathForMoveFromRowAt from: IndexPath, toProposedIndexPath to: IndexPath) -> IndexPath {
        from.section == to.section ? to : IndexPath(row: to.section < from.section ? 0 : t.numberOfRows(inSection: from.section) - 1, section: from.section)
    }
    override func tableView(_ t: UITableView, trailingSwipeActionsConfigurationForRowAt at: IndexPath) -> UISwipeActionsConfiguration? {   // an exercise also goes by swiping, like a row in Apple's own apps
        guard let id = data.itemIdentifier(for: at), let x = rows[id], x.kind == "trio" else { return nil }
        let gone = UIContextualAction(style: .destructive, title: "Remove") { [weak self] _, _, done in self?.tell?(x.k, nil); done(true) }
        gone.backgroundColor = .mRed
        return UISwipeActionsConfiguration(actions: [gone])
    }

    // ---- height: as tall as its rows, or the whole screen for the ones you type in ----
    func fitSheet(_ nav: UINavigationController) {
        guard !page, let sheet = nav.sheetPresentationController else { return }
        let set = {
            if self.face.full { sheet.detents = [.large()] }
            else if #available(iOS 16.0, *) { sheet.detents = [.custom(identifier: .init("fit")) { [weak self] room in min(self?.fit ?? room.maximumDetentValue, room.maximumDetentValue) }] }
            else { sheet.detents = [.medium(), .large()] }
        }
        if nav.viewIfLoaded?.window == nil { set() } else { sheet.animateChanges(set) }
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        if page {
            let room = max(0, low - (view.window?.safeAreaInsets.bottom ?? 0))
            if additionalSafeAreaInsets.bottom != room { additionalSafeAreaInsets.bottom = room }
            return
        }
        let h = ceil(tableView.contentSize.height + view.safeAreaInsets.top)
        guard !face.full, abs(h - fit) > 1 else { return }
        fit = h
        if #available(iOS 16.0, *), let sheet = navigationController?.sheetPresentationController {
            if view.window == nil { sheet.invalidateDetents() } else { sheet.animateChanges { sheet.invalidateDetents() } }
        }
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { gone?() }
    func presentationControllerWillDismiss(_ presentationController: UIPresentationController) { onLeaving(presentationController) { [weak self] in self?.gone?() } }
    override func traitCollectionDidChange(_ was: UITraitCollection?) {   // pictures drawn for dark are drawn again for light
        super.traitCollectionDidChange(was)
        guard page, data != nil, was?.userInterfaceStyle != traitCollection.userInterfaceStyle else { return }
        for at in tableView.indexPathsForVisibleRows ?? [] { if let id = data.itemIdentifier(for: at), let x = rows[id], let cell = tableView.cellForRow(at: at) { dress(cell, x) } }
    }

    // ---- rows ----
    private func cell(_ table: UITableView, _ at: IndexPath, _ id: String) -> UITableViewCell? {
        guard let row = rows[id] else { return nil }
        let name = ["field", "search", "cols", "trio", "area", "seg", "menu", "date", "switch", "text", "pic", "big", "wheel", "chips", "grid", "chart", "time", "slide", "mark"].contains(row.kind) ? row.kind : Self.bare(row) ? "bare" : "tap"
        let cell = table.dequeueReusableCell(withIdentifier: name, for: at)
        dress(cell, row)
        return cell
    }
    private static func bare(_ x: SheetRow) -> Bool { ["seg", "big", "pic", "search", "chips", "mark"].contains(x.kind) || (x.kind == "say" && !x.bold && !x.plain) || x.kind == "busy" }   // no white box behind it
    private func dress(_ cell: UITableViewCell, _ x: SheetRow) {
        let clear = Self.bare(x)
        if clear { cell.separatorInset = UIEdgeInsets(top: 0, left: 0, bottom: 0, right: .greatestFiniteMagnitude) }   // and no line between two of them
        cell.configurationUpdateHandler = { cell, state in
            var b = clear ? UIBackgroundConfiguration.clear() : .listGroupedCell()
            if !clear { b.backgroundColor = state.isHighlighted || state.isSelected ? .mDown : .mCard }
            cell.backgroundConfiguration = b
        }
        cell.setNeedsUpdateConfiguration()
        if let own = cell as? SheetCell {
            cell.selectionStyle = .none
            own.say = { [weak self] v in self?.tell?(x.k, v) }
            own.sayTo = { [weak self] k, v in self?.tell?(k, v) }
            own.behind = face.n < sent
            (own as? TrioCell)?.names = face.names
            own.draw(x)
            return
        }
        var c = UIListContentConfiguration.subtitleCell()
        if x.kind == "tap" || x.plain, !x.v.isEmpty, x.s.isEmpty { c = .valueCell(); c.secondaryText = x.v } else { c.secondaryText = x.s.isEmpty ? nil : x.s }
        c.text = x.t.isEmpty ? nil : x.t
        if !x.o.isEmpty {   // the small word over the name, as "Run workout"
            let all = NSMutableAttributedString(string: x.o + "\n", attributes: [.font: UIFont.preferredFont(forTextStyle: .footnote), .foregroundColor: UIColor.mLink])
            all.append(NSAttributedString(string: x.t, attributes: [.font: UIFont.preferredFont(forTextStyle: .headline), .foregroundColor: UIColor.mInk]))
            c.attributedText = all
        }
        c.textProperties.color = x.off ? .mSoft : x.red ? .mLink : x.link ? .mLink : x.kind == "say" && !x.bold && !x.plain || x.tick == "off" ? .mSoft : .mInk
        if x.kind == "say", !x.plain || !x.tick.isEmpty { c.textProperties.font = .preferredFont(forTextStyle: x.bold ? .headline : .subheadline) }
        c.secondaryTextProperties.color = .mSoft
        c.secondaryTextProperties.font = .preferredFont(forTextStyle: x.v.isEmpty || !x.s.isEmpty ? .subheadline : .body)
        c.textToSecondaryTextVerticalPadding = 2
        if let pic = SheetPics.icon(x.icon) {
            c.image = pic
            c.imageProperties.tintColor = x.off ? .mSoft : x.tint ? .mLink : .mInk
            c.imageProperties.reservedLayoutSize = CGSize(width: 28, height: 28)
            c.imageProperties.maximumSize = CGSize(width: 24, height: 24)
        }
        if let pic = SheetPics.tile(x, traitCollection) {
            c.image = pic
            c.imageProperties.reservedLayoutSize = pic.size
            if x.ring { c.textProperties.font = .preferredFont(forTextStyle: .title3) }
        }
        if !x.tick.isEmpty {
            c.image = UIImage(systemName: x.tick == "on" ? "checkmark.circle.fill" : "circle", withConfiguration: UIImage.SymbolConfiguration(textStyle: .body))
            c.imageProperties.tintColor = x.tick == "on" ? .mGoodT : .mSoft
        }
        if x.good, !x.s.isEmpty {
            let all = NSMutableAttributedString(), mark = NSTextAttachment()
            mark.image = UIImage(systemName: "checkmark.circle.fill", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote))?.withTintColor(.mGoodT.resolvedColor(with: traitCollection), renderingMode: .alwaysOriginal)
            all.append(NSAttributedString(attachment: mark))
            all.append(NSAttributedString(string: " " + x.s))
            all.addAttributes([.font: UIFont.preferredFont(forTextStyle: .subheadline), .foregroundColor: UIColor.mSoft], range: NSRange(location: 0, length: all.length))
            c.secondaryAttributedText = all
        }
        cell.contentConfiguration = c
        cell.accessoryView = nil
        cell.accessoryType = x.on ? .checkmark : x.chev && !x.off ? .disclosureIndicator : .none
        cell.tintColor = .mInk
        if x.kind == "busy" {
            let spin = UIActivityIndicatorView(style: .medium)
            spin.startAnimating()
            cell.accessoryView = spin
        } else if let i = x.items.first {   // Connect or Send at the end of an app's row
            var look = UIButton.Configuration.gray()
            look.title = i.t; look.cornerStyle = .capsule; look.baseForegroundColor = .mInk; look.baseBackgroundColor = .mDown
            look.contentInsets = .init(top: 7, leading: 14, bottom: 7, trailing: 14)
            look.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .subheadline); return a }
            let go = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in self?.tell?(i.k, nil) })
            go.isEnabled = !i.off; go.accessibilityLabel = i.s.isEmpty ? i.t : i.s; go.sizeToFit()
            cell.accessoryView = go
        } else if !x.fold.isEmpty {
            let v = UIImageView(image: UIImage(systemName: x.fold == "open" ? "chevron.up" : "chevron.down", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote)))
            v.tintColor = .mSoft
            cell.accessoryView = v
        } else if x.kind == "tap" || x.plain, !x.v.isEmpty, !x.s.isEmpty {   // a number on the right of two lines, as a recent food's calories
            let n = UILabel()
            n.text = x.v; n.font = .preferredFont(forTextStyle: .body); n.adjustsFontForContentSizeCategory = true; n.textColor = .mSoft; n.sizeToFit()
            cell.accessoryView = n
        }
        cell.accessibilityTraits = x.kind != "tap" ? .staticText : x.off ? [.button, .notEnabled] : x.on ? [.button, .selected] : .button
        cell.accessibilityValue = nil
        if !x.fold.isEmpty { cell.accessibilityValue = x.fold == "open" ? "Open" : "Closed" }
        if !x.tick.isEmpty { cell.accessibilityValue = x.tick == "on" ? "Done" : "Not yet" }
    }
    override func tableView(_ tableView: UITableView, shouldHighlightRowAt at: IndexPath) -> Bool {
        guard let id = data.itemIdentifier(for: at), let x = rows[id] else { return false }
        return x.kind == "tap" && !x.off
    }
    override func tableView(_ tableView: UITableView, didSelectRowAt at: IndexPath) {
        tableView.deselectRow(at: at, animated: true)
        guard let id = data.itemIdentifier(for: at), let x = rows[id], x.kind == "tap", !x.off else { return }
        view.endEditing(true)
        tell?(x.k, nil)
    }
    override func tableView(_ tableView: UITableView, viewForHeaderInSection s: Int) -> UIView? { face.parts.indices.contains(s) ? words(face.parts[s].head, head: true, side: face.parts[s].side, lead: face.parts[s].lead) : nil }
    override func tableView(_ tableView: UITableView, viewForFooterInSection s: Int) -> UIView? { face.parts.indices.contains(s) ? words(face.parts[s].foot, head: false) : nil }
    override func tableView(_ tableView: UITableView, heightForHeaderInSection s: Int) -> CGFloat { face.parts.indices.contains(s) && !(face.parts[s].head.isEmpty && face.parts[s].lead.isEmpty) ? UITableView.automaticDimension : 8 }
    override func tableView(_ tableView: UITableView, heightForFooterInSection s: Int) -> CGFloat { face.parts.indices.contains(s) && !face.parts[s].foot.isEmpty ? UITableView.automaticDimension : 8 }
    private func words(_ text: String, head: Bool, side: String = "", lead: String = "") -> UIView? {
        guard !text.isEmpty || !lead.isEmpty else { return nil }
        let view = UITableViewHeaderFooterView()
        var c = head ? UIListContentConfiguration.groupedHeader() : .groupedFooter()
        c.text = text
        c.textProperties.transform = .none
        c.textProperties.color = head ? .mInk : .mSoft
        if head { c.textProperties.font = UIFontMetrics(forTextStyle: .headline).scaledFont(for: .systemFont(ofSize: 17, weight: .semibold)) }
        if text.isEmpty { c.text = lead; c.textProperties.font = .preferredFont(forTextStyle: .subheadline); c.textProperties.color = .mSoft }
        else if !lead.isEmpty { c.secondaryText = lead; c.secondaryTextProperties.font = .preferredFont(forTextStyle: .subheadline); c.secondaryTextProperties.color = .mSoft; c.textToSecondaryTextVerticalPadding = 4 }
        if !side.isEmpty {   // "% of max" at the right of its heading
            let all = NSMutableAttributedString(string: text, attributes: [.font: c.textProperties.font, .foregroundColor: UIColor.mInk])
            all.append(NSAttributedString(string: "  " + side, attributes: [.font: UIFont.preferredFont(forTextStyle: .subheadline), .foregroundColor: UIColor.mSoft]))
            c.attributedText = all
        }
        view.contentConfiguration = c
        return view
    }
}
final class SheetData: UITableViewDiffableDataSource<String, String> {
    var parts: [SheetPart] = []
    var moved: ((Int, Int) -> Void)?
    private func part(_ at: IndexPath) -> SheetPart? { parts.indices.contains(at.section) ? parts[at.section] : nil }
    override func tableView(_ t: UITableView, canMoveRowAt at: IndexPath) -> Bool { part(at)?.rows.first?.kind == "ord" }
    override func tableView(_ t: UITableView, canEditRowAt at: IndexPath) -> Bool { part(at)?.rows.first?.kind == "ord" }
    override func tableView(_ t: UITableView, moveRowAt from: IndexPath, to: IndexPath) {
        guard from != to, let a = itemIdentifier(for: from), let b = itemIdentifier(for: to) else { return }
        var s = snapshot()
        if from.row < to.row { s.moveItem(a, afterItem: b) } else { s.moveItem(a, beforeItem: b) }
        apply(s, animatingDifferences: false)
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        moved?(from.row, to.row)
    }
}

enum SheetPics {
    private static var kept: [String: UIImage] = [:]
    static var last = ""
    static func read(_ src: String) -> UIImage? {
        guard let comma = src.firstIndex(of: ","), src.hasPrefix("data:image/"), let d = Data(base64Encoded: String(src[src.index(after: comma)...])) else { return nil }
        return UIImage(data: d, scale: 3)
    }
    static func icon(_ src: String) -> UIImage? {
        if src.isEmpty { return nil }
        if let i = kept[src] { return i }
        let i = read(src)?.withRenderingMode(.alwaysTemplate)
        if let i = i { kept[src] = i }
        return i
    }
}

let rowSide: CGFloat = { if #available(iOS 26.0, *) { return 20 } else { return 16 } }()   // where Apple's own rows, headings and lines start
protocol Typed { func type(_ k: String) }
class SheetCell: UITableViewCell {
    var say: ((String?) -> Void)?
    var behind = false   // an answer from before the last letter: the box being typed in keeps what was typed
    var sayTo: ((String, String?) -> Void)?
    func draw(_ x: SheetRow) {}
    func pin(_ v: UIView, _ i: NSDirectionalEdgeInsets) {
        v.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(v)
        let low = v.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -i.bottom)
        low.priority = .init(999)   // the row's first guess at its height must not break the real one
        NSLayoutConstraint.activate([v.topAnchor.constraint(equalTo: contentView.topAnchor, constant: i.top), low,
                                     v.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: i.leading), v.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -i.trailing)])
    }
    func label(_ style: UIFont.TextStyle = .body, _ color: UIColor = .mInk) -> UILabel {
        let l = UILabel()
        l.font = .preferredFont(forTextStyle: style); l.adjustsFontForContentSizeCategory = true; l.textColor = color; l.numberOfLines = 0
        return l
    }
}

final class FieldCell: SheetCell, UITextFieldDelegate, Typed {
    private let name = UILabel(), pre = UILabel(), box = UITextField(), unit = UILabel(), line = UIStackView(), more = UILabel(), all = UIStackView()
    private lazy var short = box.widthAnchor.constraint(equalToConstant: 44)
    private lazy var eye = UIButton(type: .system, primaryAction: UIAction { [weak self] _ in self?.peek() })
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        for l in [name, pre, unit] { l.font = .preferredFont(forTextStyle: .body); l.adjustsFontForContentSizeCategory = true; l.setContentHuggingPriority(.required, for: .horizontal); l.setContentCompressionResistancePriority(.required, for: .horizontal) }
        name.textColor = .mInk; unit.textColor = .mSoft; pre.textColor = .mSoft; pre.isAccessibilityElement = false
        more.font = .preferredFont(forTextStyle: .footnote); more.adjustsFontForContentSizeCategory = true; more.textColor = .mSoft; more.numberOfLines = 0
        box.font = .preferredFont(forTextStyle: .body); box.adjustsFontForContentSizeCategory = true; box.textColor = .mInk; box.tintColor = .mLink
        box.delegate = self; box.returnKeyType = .default; box.clearButtonMode = .never
        box.addTarget(self, action: #selector(typed), for: .editingChanged)
        box.heightAnchor.constraint(greaterThanOrEqualToConstant: 28).isActive = true
        for v in [name, pre, box, unit] { line.addArrangedSubview(v) }
        line.spacing = 10; line.alignment = .center; line.setCustomSpacing(1, after: pre)
        all.axis = .vertical; all.spacing = 3; all.addArrangedSubview(line); all.addArrangedSubview(more)
        pin(all, .init(top: 8, leading: rowSide, bottom: 8, trailing: rowSide))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        let alone = x.t.isEmpty
        line.axis = !alone && traitCollection.preferredContentSizeCategory.isAccessibilityCategory ? .vertical : .horizontal
        line.alignment = line.axis == .vertical ? .fill : .center
        name.text = x.t; name.isHidden = alone; name.isAccessibilityElement = false; name.numberOfLines = line.axis == .vertical ? 0 : 1
        unit.text = x.u; unit.isHidden = x.u.isEmpty; unit.isAccessibilityElement = false
        pre.text = x.pre; pre.isHidden = x.pre.isEmpty; short.isActive = !x.pre.isEmpty
        name.setContentHuggingPriority(x.pre.isEmpty ? .required : .defaultLow, for: .horizontal)
        more.text = x.d; more.isHidden = x.d.isEmpty
        box.textContentType = x.mail == "new-password" ? .newPassword : x.mail == "current-password" ? .password : x.mail == "email" ? .emailAddress : nil
        if x.sec, box.rightView == nil { box.isSecureTextEntry = true; box.rightView = eye; box.rightViewMode = .always; eyed() }
        if !x.sec, box.rightView != nil { box.isSecureTextEntry = false; box.rightView = nil; box.text = "" }
        box.textAlignment = alone || line.axis == .vertical ? .natural : .right
        if !x.sec, box.text != x.v && !(box.isFirstResponder && behind) { box.text = x.v }   // what the page kept wins, e.g. a number scaled from another box
        box.attributedPlaceholder = NSAttributedString(string: x.ph, attributes: [.foregroundColor: UIColor.mSoft.withAlphaComponent(0.75)])
        box.keyboardType = x.mail == "email" ? .emailAddress : x.num == "n" ? .numberPad : x.num == "d" ? .decimalPad : x.num == "t" ? .numbersAndPunctuation : .default
        box.autocapitalizationType = x.mail.isEmpty ? .sentences : .none
        box.autocorrectionType = x.num.isEmpty && x.mail.isEmpty ? .default : .no
        box.isEnabled = !x.off
        box.accessibilityLabel = x.s.isEmpty ? (alone ? x.ph : x.t) : x.s
    }
    @objc private func typed() { say?(box.text ?? "") }
    private func eyed() {
        eye.setImage(UIImage(systemName: box.isSecureTextEntry ? "eye" : "eye.slash", withConfiguration: UIImage.SymbolConfiguration(textStyle: .subheadline)), for: .normal)
        eye.tintColor = .mSoft; eye.accessibilityLabel = box.isSecureTextEntry ? "Show password" : "Hide password"; eye.frame = CGRect(x: 0, y: 0, width: 40, height: 44)
    }
    private func peek() { box.isSecureTextEntry.toggle(); eyed(); UISelectionFeedbackGenerator().selectionChanged() }
    func textFieldShouldReturn(_ box: UITextField) -> Bool { box.resignFirstResponder(); return true }
    func textFieldDidBeginEditing(_ box: UITextField) { if [.numberPad, .decimalPad].contains(box.keyboardType) { DispatchQueue.main.async { box.selectAll(nil) } } }   // a number is replaced, not added to
    func type(_ k: String) { box.becomeFirstResponder() }
}

final class AreaCell: SheetCell, UITextViewDelegate, Typed {
    private let box = UITextView(), hint = UILabel()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        box.font = .preferredFont(forTextStyle: .body); box.adjustsFontForContentSizeCategory = true; box.textColor = .mInk; box.tintColor = .mLink; box.backgroundColor = .clear
        box.isScrollEnabled = false; box.textContainerInset = .zero; box.textContainer.lineFragmentPadding = 0; box.delegate = self
        pin(box, .init(top: 12, leading: rowSide, bottom: 12, trailing: rowSide))
        box.heightAnchor.constraint(greaterThanOrEqualToConstant: 88).isActive = true
        hint.font = .preferredFont(forTextStyle: .body); hint.adjustsFontForContentSizeCategory = true; hint.textColor = UIColor.mSoft.withAlphaComponent(0.75); hint.numberOfLines = 0; hint.isAccessibilityElement = false
        hint.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(hint)
        NSLayoutConstraint.activate([hint.topAnchor.constraint(equalTo: box.topAnchor), hint.leadingAnchor.constraint(equalTo: box.leadingAnchor), hint.trailingAnchor.constraint(equalTo: box.trailingAnchor)])
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        if box.text != x.v && box.markedTextRange == nil && !(box.isFirstResponder && behind) { box.text = x.v }
        hint.text = x.ph; hint.isHidden = !box.text.isEmpty
        box.accessibilityLabel = x.s.isEmpty ? x.ph : x.s
    }
    func textViewDidChange(_ box: UITextView) {
        hint.isHidden = !box.text.isEmpty
        say?(box.text)
        if let table = sequence(first: superview, next: { $0?.superview }).first(where: { $0 is UITableView }) as? UITableView { UIView.performWithoutAnimation { table.beginUpdates(); table.endUpdates() } }
    }
    func type(_ k: String) { box.becomeFirstResponder() }
}

final class SegCell: SheetCell {
    private let bar = UISegmentedControl()
    private var items: [SheetItem] = []
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        bar.addTarget(self, action: #selector(picked), for: .valueChanged)
        bar.backgroundColor = .mCard
        bar.setTitleTextAttributes([.foregroundColor: UIColor.mInk], for: .normal)
        pin(bar, .init(top: 2, leading: 0, bottom: 2, trailing: 0))
        bar.heightAnchor.constraint(greaterThanOrEqualToConstant: 36).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        if items.map({ $0.t }) != x.items.map({ $0.t }) { bar.removeAllSegments(); for (n, i) in x.items.enumerated() { bar.insertSegment(withTitle: i.t, at: n, animated: false) } }
        items = x.items
        bar.apportionsSegmentWidthsByContent = items.count > 4
        bar.selectedSegmentIndex = items.firstIndex { $0.on } ?? UISegmentedControl.noSegment
        bar.accessibilityLabel = x.t
    }
    @objc private func picked() {
        guard items.indices.contains(bar.selectedSegmentIndex) else { return }
        UISelectionFeedbackGenerator().selectionChanged()
        sayTo?(items[bar.selectedSegmentIndex].k, nil)
    }
}

final class MenuCell: SheetCell {
    private let name = UILabel(), pick = UIButton(type: .system), line = UIStackView()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        name.font = .preferredFont(forTextStyle: .body); name.adjustsFontForContentSizeCategory = true; name.textColor = .mInk; name.numberOfLines = 0
        pick.showsMenuAsPrimaryAction = true; pick.changesSelectionAsPrimaryAction = false
        pick.setContentHuggingPriority(.required, for: .horizontal)
        line.addArrangedSubview(name); line.addArrangedSubview(pick); line.spacing = 10; line.alignment = .center
        pin(line, .init(top: 4, leading: rowSide, bottom: 4, trailing: 6))
        pick.heightAnchor.constraint(greaterThanOrEqualToConstant: 36).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        name.text = x.t
        var c = UIButton.Configuration.plain()
        c.title = x.items.first { $0.on }?.t ?? x.v
        c.image = UIImage(systemName: "chevron.up.chevron.down", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote))
        c.imagePlacement = .trailing; c.imagePadding = 5; c.baseForegroundColor = .mSoft; c.titleLineBreakMode = .byTruncatingTail
        pick.configuration = c
        pick.isEnabled = !x.off
        pick.accessibilityLabel = x.t; pick.accessibilityValue = c.title
        pick.menu = UIMenu(children: x.items.map { i in UIAction(title: i.t, state: i.on ? .on : .off) { [weak self] _ in x.mode == "tap" ? self?.sayTo?(i.k, nil) : self?.say?(i.k) } })
    }
}

final class DateCell: SheetCell {
    private let name = UILabel(), pick = UIDatePicker(), line = UIStackView(), more = UILabel(), all = UIStackView()
    private var mode = "date"
    private static func form(_ mode: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX"); f.calendar = Calendar(identifier: .gregorian)
        f.dateFormat = mode == "time" ? "HH:mm" : mode == "both" ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd"
        return f
    }
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        name.font = .preferredFont(forTextStyle: .body); name.adjustsFontForContentSizeCategory = true; name.textColor = .mInk; name.numberOfLines = 0
        pick.preferredDatePickerStyle = .compact; pick.tintColor = .mLink
        pick.addTarget(self, action: #selector(picked), for: .valueChanged)
        pick.setContentHuggingPriority(.required, for: .horizontal)
        line.addArrangedSubview(name); line.addArrangedSubview(pick); line.spacing = 10; line.alignment = .center
        more.font = .preferredFont(forTextStyle: .footnote); more.adjustsFontForContentSizeCategory = true; more.textColor = .mSoft; more.numberOfLines = 0
        all.axis = .vertical; all.spacing = 3; all.addArrangedSubview(line); all.addArrangedSubview(more)
        pin(all, .init(top: 5, leading: rowSide, bottom: 5, trailing: 12))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        mode = x.mode.isEmpty ? "date" : x.mode
        let f = Self.form(mode)
        name.text = x.t; more.text = x.d; more.isHidden = x.d.isEmpty
        pick.datePickerMode = mode == "time" ? .time : mode == "both" ? .dateAndTime : .date
        pick.minimumDate = f.date(from: x.min); pick.maximumDate = f.date(from: x.max)
        if let d = f.date(from: x.v), f.string(from: pick.date) != x.v { pick.date = d }
        pick.isEnabled = !x.off
        pick.accessibilityLabel = x.t
    }
    @objc private func picked() { say?(Self.form(mode).string(from: pick.date)) }
}

final class SwitchCell: SheetCell {
    private let name = UILabel(), more = UILabel(), on = UISwitch(), pic = UIImageView(), words = UIStackView(), line = UIStackView()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        name.font = .preferredFont(forTextStyle: .body); name.textColor = .mInk
        more.font = .preferredFont(forTextStyle: .subheadline); more.textColor = .mSoft
        for l in [name, more] { l.adjustsFontForContentSizeCategory = true; l.numberOfLines = 0; words.addArrangedSubview(l) }
        words.axis = .vertical; words.spacing = 2
        on.onTintColor = .mRed
        on.addTarget(self, action: #selector(flip), for: .valueChanged)
        on.setContentHuggingPriority(.required, for: .horizontal); on.setContentCompressionResistancePriority(.required, for: .horizontal)
        pic.tintColor = .mInk; pic.contentMode = .scaleAspectFit; pic.widthAnchor.constraint(equalToConstant: 28).isActive = true; pic.heightAnchor.constraint(equalToConstant: 24).isActive = true
        line.addArrangedSubview(pic); line.addArrangedSubview(words); line.addArrangedSubview(on); line.spacing = 12; line.alignment = .center
        pin(line, .init(top: 8, leading: rowSide, bottom: 8, trailing: rowSide))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        name.text = x.t; more.text = x.s; more.isHidden = x.s.isEmpty; pic.image = SheetPics.icon(x.icon); pic.isHidden = x.icon.isEmpty
        if on.isOn != x.on { on.setOn(x.on, animated: window != nil) }
        on.isEnabled = !x.off
        on.accessibilityLabel = x.t; on.accessibilityHint = x.s
        name.isAccessibilityElement = false; more.isAccessibilityElement = false
    }
    @objc private func flip() { say?(on.isOn ? "1" : "") }
}

final class PicCell: SheetCell {
    private let pic = UIImageView(), off = UIButton(type: .close)
    private var src = ""
    private lazy var high = pic.heightAnchor.constraint(equalToConstant: 180)
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        pic.contentMode = .scaleAspectFill; pic.clipsToBounds = true; pic.layer.cornerRadius = 16; pic.layer.cornerCurve = .continuous
        pin(pic, .init(top: 2, leading: 0, bottom: 2, trailing: 0))
        high.isActive = true
        off.addAction(UIAction { [weak self] _ in self?.say?(nil) }, for: .touchUpInside)
        off.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(off)
        NSLayoutConstraint.activate([off.topAnchor.constraint(equalTo: pic.topAnchor, constant: 10), off.trailingAnchor.constraint(equalTo: pic.trailingAnchor, constant: -10)])
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        let fit = x.mode == "fit"   // a QR code: whole, on white so a camera can read it
        pic.contentMode = fit ? .scaleAspectFit : .scaleAspectFill; pic.backgroundColor = fit ? .white : .clear; high.constant = fit ? 248 : 180
        if x.src != "=" { SheetPics.last = x.src }   // "=": the picture it already has
        if src != SheetPics.last { src = SheetPics.last; pic.image = SheetPics.read(src) }
        pic.isAccessibilityElement = true; pic.accessibilityLabel = x.t
        off.isHidden = x.k.isEmpty; off.accessibilityLabel = x.s
    }
}

final class WheelCell: SheetCell, UIPickerViewDataSource, UIPickerViewDelegate {
    private let wheel = UIPickerView(), caps = UIStackView(), all = UIStackView()
    private var cols: [(k: String, l: String, v: [String])] = [], at: [Int] = []
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        wheel.dataSource = self; wheel.delegate = self
        caps.distribution = .fillEqually; caps.isAccessibilityElement = false
        all.axis = .vertical; all.addArrangedSubview(caps); all.addArrangedSubview(wheel)
        pin(all, .init(top: 6, leading: 8, bottom: 6, trailing: 8))
        wheel.heightAnchor.constraint(equalToConstant: 190).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        let next = x.lines.map { (k: $0.k, l: $0.t, v: $0.s.components(separatedBy: "\n")) }, to = x.lines.map { Int($0.ph) ?? 0 }
        let new = cols.map { $0.v } != next.map { $0.v }
        cols = next
        if new { wheel.reloadAllComponents() }
        for (c, n) in to.enumerated() where new || !at.indices.contains(c) || at[c] != n {
            if !new, behind { continue }
            if wheel.selectedRow(inComponent: c) != n, cols[c].v.indices.contains(n) { wheel.selectRow(n, inComponent: c, animated: !new && window != nil) }
        }
        if new || !behind { at = to }
        for v in caps.arrangedSubviews { v.removeFromSuperview() }
        for i in x.items { let l = label(.subheadline, .mSoft); l.text = i.t; l.textAlignment = .center; caps.addArrangedSubview(l) }
        caps.isHidden = x.items.isEmpty
    }
    func numberOfComponents(in v: UIPickerView) -> Int { cols.count }
    func pickerView(_ v: UIPickerView, numberOfRowsInComponent c: Int) -> Int { cols[c].v.count }
    private var font: UIFont { UIFontMetrics(forTextStyle: .title3).scaledFont(for: .systemFont(ofSize: 21), maximumPointSize: cols.count > 2 ? 24 : 34) }
    func pickerView(_ v: UIPickerView, rowHeightForComponent c: Int) -> CGFloat { ceil(font.lineHeight) + 9 }
    func pickerView(_ v: UIPickerView, viewForRow r: Int, forComponent c: Int, reusing old: UIView?) -> UIView {
        let l = old as? UILabel ?? UILabel()
        l.text = cols[c].v[r]; l.font = font; l.textColor = .mInk; l.textAlignment = .center; l.adjustsFontSizeToFitWidth = true; l.minimumScaleFactor = 0.6
        return l
    }
    func pickerView(_ v: UIPickerView, accessibilityLabelForComponent c: Int) -> String? { cols[c].l }
    func pickerView(_ v: UIPickerView, didSelectRow r: Int, inComponent c: Int) {
        if at.indices.contains(c) { at[c] = r }
        sayTo?(cols[c].k, String(r))
    }
}

// short suggestions to tap, as many on a line as fit
final class ChipsCell: SheetCell {
    private var chips: [UIButton] = [], seen: [SheetItem] = []
    override func draw(_ x: SheetRow) {
        guard x.items != seen else { return }
        seen = x.items
        chips.forEach { $0.removeFromSuperview() }
        chips = x.items.map { i in
            var c = UIButton.Configuration.filled()
            c.title = i.t; c.cornerStyle = .capsule; c.baseBackgroundColor = i.on ? .mInk : .mCard; c.baseForegroundColor = i.on ? .mPage : .mInk
            c.contentInsets = .init(top: 8, leading: 14, bottom: 8, trailing: 14)
            c.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .subheadline); return a }
            let b = UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in UISelectionFeedbackGenerator().selectionChanged(); self?.sayTo?(i.k, nil) })
            b.isEnabled = !i.off; b.accessibilityTraits = i.on ? [.button, .selected] : .button; b.accessibilityLabel = i.s.isEmpty ? i.t : i.s
            contentView.addSubview(b)
            return b
        }
        setNeedsLayout()
    }
    private func place(_ wide: CGFloat, _ set: Bool) -> CGFloat {
        var x: CGFloat = 0, y: CGFloat = 4, line: CGFloat = 0
        for b in chips {
            let s = b.sizeThatFits(CGSize(width: wide, height: .greatestFiniteMagnitude)), w = min(ceil(s.width), wide), h = max(36, ceil(s.height))
            if x > 0, x + w > wide { x = 0; y += line + 8; line = 0 }
            if set { b.frame = CGRect(x: x, y: y, width: w, height: h) }
            x += w + 8; line = max(line, h)
        }
        return y + line + 4
    }
    override func layoutSubviews() { super.layoutSubviews(); _ = place(contentView.bounds.width, true) }
    override func systemLayoutSizeFitting(_ size: CGSize, withHorizontalFittingPriority a: UILayoutPriority, verticalFittingPriority b: UILayoutPriority) -> CGSize { CGSize(width: size.width, height: place(size.width, false)) }
}

// days to tap, a week to a line, as in Apple's Calendar: the picked one is filled, a dot says what is planned
final class GridCell: SheetCell {
    private let all = UIStackView()
    private var days: [DayView] = [], heads: [String] = []
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        all.axis = .vertical; all.spacing = 4
        pin(all, .init(top: 10, leading: 8, bottom: 10, trailing: 8))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        let h = x.lines.map { $0.t }
        if days.count != x.items.count || heads != h {
            for v in all.arrangedSubviews { v.removeFromSuperview() }
            heads = h
            if !h.isEmpty { all.addArrangedSubview(line(h.map { s in let l = label(.caption1, .mSoft); l.maximumContentSizeCategory = .accessibilityMedium; l.text = s; l.textAlignment = .center; l.isAccessibilityElement = false; return l })) }
            days = x.items.map { _ in DayView() }
            for n in stride(from: 0, to: days.count, by: 7) { all.addArrangedSubview(line(Array(days[n..<min(n + 7, days.count)]))) }
        }
        let small = x.items.contains { !$0.ph.isEmpty }, dots = x.items.contains { !$0.c.isEmpty }
        for (d, i) in zip(days, x.items) { d.draw(i, small, dots) { [weak self] in self?.sayTo?(i.k, nil) } }
    }
    private func line(_ v: [UIView]) -> UIStackView {
        let s = UIStackView(arrangedSubviews: v)
        s.distribution = .fillEqually
        return s
    }
}
final class DayView: UIControl {
    private let top = UILabel(), num = UILabel(), disc = UIView(), dot = UIView(), line = UIStackView()
    private var tap: (() -> Void)?
    override init(frame: CGRect) {
        super.init(frame: frame)
        for l in [top, num] { l.adjustsFontForContentSizeCategory = true; l.maximumContentSizeCategory = .extraExtraExtraLarge; l.textAlignment = .center }
        top.font = .preferredFont(forTextStyle: .caption2); top.adjustsFontSizeToFitWidth = true; top.minimumScaleFactor = 0.7
        num.font = UIFontMetrics(forTextStyle: .title3).scaledFont(for: .systemFont(ofSize: 19))
        disc.layer.cornerRadius = 19; dot.layer.cornerRadius = 3
        num.translatesAutoresizingMaskIntoConstraints = false
        disc.addSubview(num)
        for v in [top, disc, dot] { line.addArrangedSubview(v) }
        line.axis = .vertical; line.alignment = .center; line.spacing = 2; line.isUserInteractionEnabled = false; line.translatesAutoresizingMaskIntoConstraints = false
        addSubview(line)
        NSLayoutConstraint.activate([line.topAnchor.constraint(equalTo: topAnchor, constant: 2), line.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -2), line.centerXAnchor.constraint(equalTo: centerXAnchor), line.widthAnchor.constraint(lessThanOrEqualTo: widthAnchor),
                                     disc.widthAnchor.constraint(equalToConstant: 38), disc.heightAnchor.constraint(equalToConstant: 38), dot.widthAnchor.constraint(equalToConstant: 6), dot.heightAnchor.constraint(equalToConstant: 6),
                                     num.centerXAnchor.constraint(equalTo: disc.centerXAnchor), num.centerYAnchor.constraint(equalTo: disc.centerYAnchor)])
        isAccessibilityElement = true
        addAction(UIAction { [weak self] _ in UISelectionFeedbackGenerator().selectionChanged(); self?.tap?() }, for: .touchUpInside)
    }
    required init?(coder: NSCoder) { nil }
    override var isHighlighted: Bool { didSet { alpha = isHighlighted ? 0.5 : 1 } }
    func draw(_ i: SheetItem, _ small: Bool, _ dots: Bool, _ tap: @escaping () -> Void) {
        self.tap = tap
        top.text = i.ph.isEmpty ? " " : i.ph; top.isHidden = !small; top.textColor = .mSoft
        num.text = i.t; num.textColor = i.on ? .mPage : i.off ? UIColor.mSoft.withAlphaComponent(0.55) : .mInk
        disc.backgroundColor = i.on ? .mInk : .clear
        let c = i.c.split(separator: ",").compactMap { Double($0.trimmingCharacters(in: .whitespaces)) }
        dot.isHidden = !dots; dot.backgroundColor = c.count == 3 ? UIColor(red: c[0] / 255, green: c[1] / 255, blue: c[2] / 255, alpha: i.off ? 0.45 : 1) : .clear
        isEnabled = !i.off
        accessibilityLabel = i.s.isEmpty ? i.t : i.s
        accessibilityTraits = i.off ? [.button, .notEnabled] : i.on ? [.button, .selected] : .button
    }
}

// one number over time. A finger on it reads each day, with a tick per day, as in Apple's Health
final class ChartCell: SheetCell, UIGestureRecognizerDelegate {
    private let num = UILabel(), day = UILabel(), plot = PlotView()
    private var x: SheetRow?, at: Int?
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        for (l, f) in [(num, UIFontMetrics(forTextStyle: .title1).scaledFont(for: .monospacedDigitSystemFont(ofSize: 28, weight: .bold))), (day, UIFont.preferredFont(forTextStyle: .subheadline))] { l.font = f; l.adjustsFontForContentSizeCategory = true }
        num.textColor = .mInk; day.textColor = .mSoft
        let all = UIStackView(arrangedSubviews: [num, day, plot])
        all.axis = .vertical; all.setCustomSpacing(14, after: day)
        pin(all, .init(top: 14, leading: rowSide, bottom: 14, trailing: rowSide))
        plot.heightAnchor.constraint(equalToConstant: 170).isActive = true
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(read(_:)))
        hold.minimumPressDuration = 0.08; hold.allowableMovement = 12; hold.delegate = self
        plot.addGestureRecognizer(hold)
        isAccessibilityElement = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) { let new = self.x?.items != x.items; self.x = x; if new { at = nil; plot.take(x.items.map { Double($0.ph) }, x.mode == "bars") }; say() }
    private var last: Int? { x?.items.lastIndex { !$0.ph.isEmpty } }
    private func say() {
        guard let x = x, let n = at ?? last else { return }
        num.text = x.items[n].s.isEmpty ? "No reading" : x.items[n].s; day.text = x.items[n].t
        plot.pick = at; plot.end = last
        let got = x.items.filter { !$0.ph.isEmpty }
        accessibilityLabel = x.t + ", " + got.suffix(7).map { $0.t + " " + $0.s }.joined(separator: ", ")
    }
    @objc private func read(_ g: UIGestureRecognizer) {
        guard let x = x, x.items.count > 1 else { return }
        if g.state == .ended || g.state == .cancelled || g.state == .failed { at = nil; say(); return }
        let n = plot.day(g.location(in: plot).x)
        if n != at { at = n; UISelectionFeedbackGenerator().selectionChanged(); say() }
    }
}
final class PlotView: UIView {
    private var v: [Double?] = [], bars = false
    var pick: Int? { didSet { if pick != oldValue { setNeedsDisplay() } } }
    var end: Int? { didSet { if end != oldValue { setNeedsDisplay() } } }
    override init(frame: CGRect) { super.init(frame: frame); isOpaque = false; backgroundColor = .clear; contentMode = .redraw }
    required init?(coder: NSCoder) { nil }
    func take(_ v: [Double?], _ bars: Bool) { self.v = v; self.bars = bars; setNeedsDisplay() }
    private func spot(_ n: Int) -> CGFloat { bars ? (CGFloat(n) + 0.5) * bounds.width / CGFloat(v.count) : 6 + CGFloat(n) * (bounds.width - 12) / CGFloat(max(1, v.count - 1)) }
    func day(_ x: CGFloat) -> Int { let n = bars ? Int(x / bounds.width * CGFloat(v.count)) : Int(((x - 6) / max(1, bounds.width - 12) * CGFloat(v.count - 1)).rounded()); return min(max(n, 0), v.count - 1) }
    override func draw(_ r: CGRect) {
        let got = v.compactMap { $0 }
        guard let hi = got.max(), let least = got.min() else { return }
        let pad = max(hi - least, hi * 0.04) * 0.25, lo = bars ? 0 : least - pad, top = bars ? hi : hi + pad, high = bounds.height
        func y(_ q: Double) -> CGFloat { top > lo ? high - 2 - CGFloat((q - lo) / (top - lo)) * (high - 8) : high / 2 }
        UIColor.mSoft.withAlphaComponent(0.18).setFill()
        for k in 0...3 { UIRectFill(CGRect(x: 0, y: min(high - 0.5, CGFloat(k) * (high - 0.5) / 3), width: bounds.width, height: 0.5)) }
        let now = pick ?? end
        if bars {
            let w = min(34, bounds.width / CGFloat(v.count) * 0.68)
            for (n, q) in v.enumerated() { guard let q = q else { continue }
                (n == now ? UIColor.mInk : UIColor.mMark).setFill()
                UIBezierPath(roundedRect: CGRect(x: spot(n) - w / 2, y: y(q), width: w, height: high - y(q)), byRoundingCorners: [.topLeft, .topRight], cornerRadii: CGSize(width: min(6, w / 3), height: min(6, w / 3))).fill() }
            return
        }
        if let p = pick { UIColor.mSoft.withAlphaComponent(0.5).setFill(); UIRectFill(CGRect(x: spot(p) - 0.5, y: 0, width: 1, height: high)) }
        let line = UIBezierPath()
        line.lineWidth = 2.5; line.lineJoinStyle = .round; line.lineCapStyle = .round
        for (n, q) in v.enumerated() { if let q = q { let c = CGPoint(x: spot(n), y: y(q)); if line.isEmpty { line.move(to: c) } else { line.addLine(to: c) } } }
        UIColor.mInk.setStroke(); line.stroke()
        if let n = now, let q = v[n] { UIColor.mCard.setFill(); let c = CGPoint(x: spot(n), y: y(q)); UIBezierPath(ovalIn: CGRect(x: c.x - 7, y: c.y - 7, width: 14, height: 14)).fill(); UIColor.mInk.setFill(); UIBezierPath(ovalIn: CGRect(x: c.x - 4.5, y: c.y - 4.5, width: 9, height: 9)).fill() }
    }
    override func traitCollectionDidChange(_ was: UITraitCollection?) { super.traitCollectionDidChange(was); setNeedsDisplay() }
}

// a length of time: one row, and Apple's timer wheel under it while it is being set
final class TimeCell: SheetCell, UIPickerViewDataSource, UIPickerViewDelegate {
    private let name = UILabel(), value = UIButton(type: .system), wheel = UIPickerView(), all = UIStackView()
    private var keys: [String] = [], now = [0, 0, 0]
    private let most = [24, 60, 60], unit = ["hr", "min", "sec"]
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        name.font = .preferredFont(forTextStyle: .body); name.adjustsFontForContentSizeCategory = true; name.textColor = .mInk
        value.addAction(UIAction { [weak self] _ in self?.turn() }, for: .touchUpInside)
        value.setContentHuggingPriority(.required, for: .horizontal)
        let line = UIStackView(arrangedSubviews: [name, value])
        line.alignment = .center
        line.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        wheel.dataSource = self; wheel.delegate = self; wheel.isHidden = true
        let high = wheel.heightAnchor.constraint(equalToConstant: 180); high.priority = .init(998); high.isActive = true
        all.axis = .vertical; all.addArrangedSubview(line); all.addArrangedSubview(wheel)
        pin(all, .init(top: 2, leading: rowSide, bottom: 2, trailing: rowSide))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        name.text = x.t; keys = x.lines.map { $0.k }
        if !behind { now = x.lines.map { Int($0.s) ?? 0 }; for (c, n) in now.enumerated() where c < 3 && n < most[c] && wheel.selectedRow(inComponent: c) != n { wheel.selectRow(n, inComponent: c, animated: false) } }
        show()
    }
    private func show() {
        var c = UIButton.Configuration.gray()
        let set = now.contains { $0 > 0 }
        c.title = set ? (now[0] > 0 ? "\(now[0]):" + String(format: "%02d:%02d", now[1], now[2]) : String(format: "%d:%02d", now[1], now[2])) : "Set"
        c.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFontMetrics(forTextStyle: .body).scaledFont(for: .monospacedDigitSystemFont(ofSize: 17, weight: .regular)); return a }
        c.baseBackgroundColor = .mDown; c.baseForegroundColor = wheel.isHidden ? .mInk : .mLink; c.cornerStyle = .capsule
        value.configuration = c
        value.accessibilityLabel = (name.text ?? "") + ", " + (set ? "\(now[0]) hours, \(now[1]) minutes, \(now[2]) seconds" : "not set")
    }
    private func turn() {
        window?.endEditing(true)
        var v: UIView? = self
        while let x = v, !(x is UITableView) { v = x.superview }
        UISelectionFeedbackGenerator().selectionChanged()
        wheel.isHidden.toggle(); wheel.alpha = wheel.isHidden ? 0 : 1; show()
        (v as? UITableView)?.performBatchUpdates(nil)   // the row grows in place
    }
    override func prepareForReuse() { super.prepareForReuse(); wheel.isHidden = true }
    func numberOfComponents(in v: UIPickerView) -> Int { 3 }
    func pickerView(_ v: UIPickerView, numberOfRowsInComponent c: Int) -> Int { most[c] }
    func pickerView(_ v: UIPickerView, viewForRow r: Int, forComponent c: Int, reusing old: UIView?) -> UIView {
        let l = old as? UILabel ?? UILabel()
        l.text = "\(r) " + unit[c]; l.font = .monospacedDigitSystemFont(ofSize: 20, weight: .regular); l.textColor = .mInk; l.textAlignment = .center
        return l
    }
    func pickerView(_ v: UIPickerView, accessibilityLabelForComponent c: Int) -> String? { ["Hours", "Minutes", "Seconds"][c] }
    func pickerView(_ v: UIPickerView, didSelectRow r: Int, inComponent c: Int) {
        now[c] = r; show()
        if keys.indices.contains(c) { sayTo?(keys[c], r == 0 ? "" : String(r)) }
    }
}

// 1 to 10 on Apple's slider: a tick at every step, and the word for it
final class SlideCell: SheetCell {
    private let name = UILabel(), word = UILabel(), bar = StepSlider(), low = UILabel(), high = UILabel()
    private var keys: [SheetItem] = [], at = 0
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        for (l, f, c) in [(name, UIFont.TextStyle.body, UIColor.mInk), (word, .body, .mSoft), (low, .footnote, .mSoft), (high, .footnote, .mSoft)] { l.font = .preferredFont(forTextStyle: f); l.adjustsFontForContentSizeCategory = true; l.textColor = c; l.numberOfLines = 0 }
        high.textAlignment = .right; word.textAlignment = .right
        name.setContentCompressionResistancePriority(.init(751), for: .horizontal)
        bar.minimumTrackTintColor = .mRed; bar.minimumValue = 1; bar.maximumValue = 10
        bar.addAction(UIAction { [weak self] _ in self?.slid() }, for: .valueChanged)
        bar.step = { [weak self] d in guard let self = self else { return }; self.go(min(10, max(1, (self.at == 0 ? 5 : self.at) + d))) }
        let top = UIStackView(arrangedSubviews: [name, word]), ends = UIStackView(arrangedSubviews: [low, high]), all = UIStackView(arrangedSubviews: [top, bar, ends])
        top.spacing = 10; ends.distribution = .fillEqually; all.axis = .vertical; all.spacing = 8
        pin(all, .init(top: 12, leading: rowSide, bottom: 12, trailing: rowSide))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        keys = x.items; name.text = x.t; low.text = x.pre; high.text = x.u
        bar.accessibilityLabel = x.t
        if behind { return }
        at = Int(x.num) ?? 0; word.text = x.v
        if !bar.isTracking { bar.setValue(Float(at == 0 ? 5 : at), animated: window != nil) }
        bar.alpha = at == 0 ? 0.55 : 1; bar.accessibilityValue = x.v
    }
    private func slid() { go(Int(bar.value.rounded())); if !bar.isTracking { bar.setValue(Float(at), animated: true) } }
    private func go(_ n: Int) {
        guard n != at, keys.indices.contains(n - 1) else { return }
        at = n; bar.alpha = 1; UISelectionFeedbackGenerator().selectionChanged()
        word.text = String(n); sayTo?(keys[n - 1].k, nil)
    }
}
final class StepSlider: UISlider {
    var step: ((Int) -> Void)?
    override func accessibilityIncrement() { step?(1) }
    override func accessibilityDecrement() { step?(-1) }
}

// another brand's own button, exactly as that brand draws it
final class MarkCell: SheetCell {
    private let b = UIButton(type: .custom)
    private var src = ""
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        b.addAction(UIAction { [weak self] _ in self?.say?(nil) }, for: .touchUpInside)
        b.imageView?.contentMode = .scaleAspectFit; b.contentHorizontalAlignment = .fill; b.contentVerticalAlignment = .fill
        b.translatesAutoresizingMaskIntoConstraints = false; contentView.addSubview(b)
        NSLayoutConstraint.activate([b.widthAnchor.constraint(equalToConstant: 237), b.heightAnchor.constraint(equalToConstant: 48), b.centerXAnchor.constraint(equalTo: contentView.centerXAnchor), b.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 6), b.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -6)])
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        b.accessibilityLabel = x.t
        guard x.src != src else { return }
        src = x.src
        b.setImage(src.range(of: ",").flatMap { Data(base64Encoded: String(src[$0.upperBound...])) }.flatMap { UIImage(data: $0) }, for: .normal)
    }
}

final class BigCell: SheetCell {
    private let big = UIButton(type: .system)
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        big.addAction(UIAction { [weak self] _ in self?.say?(nil) }, for: .touchUpInside)
        pin(big, .init(top: 5, leading: 0, bottom: 5, trailing: 0))
        big.heightAnchor.constraint(greaterThanOrEqualToConstant: 50).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        var c = x.fill ? UIButton.Configuration.filled() : .gray()
        c.cornerStyle = .capsule
        c.title = x.t
        c.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .headline); return a }
        c.baseBackgroundColor = x.fill ? .mRed : .mCard
        c.baseForegroundColor = x.fill ? .white : x.red ? .mLink : .mInk
        c.image = SheetPics.icon(x.icon); c.imagePadding = 8
        big.configuration = c
        big.isEnabled = !x.off
    }
}

final class SearchCell: SheetCell, UITextFieldDelegate, Typed {
    private let box = UISearchTextField()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        box.font = .preferredFont(forTextStyle: .body); box.adjustsFontForContentSizeCategory = true; box.textColor = .mInk; box.tintColor = .mLink; box.backgroundColor = .mCard
        box.returnKeyType = .search; box.autocorrectionType = .no; box.delegate = self
        box.addAction(UIAction { [weak self] _ in self?.say?(self?.box.text ?? "") }, for: .editingChanged)
        pin(box, .init(top: 2, leading: 0, bottom: 2, trailing: 0))
        box.heightAnchor.constraint(greaterThanOrEqualToConstant: 40).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        if box.text != x.v && !(box.isFirstResponder && behind) { box.text = x.v }
        box.attributedPlaceholder = NSAttributedString(string: x.ph, attributes: [.foregroundColor: UIColor.mSoft])
        box.accessibilityLabel = x.s
    }
    func textFieldShouldReturn(_ b: UITextField) -> Bool { b.resignFirstResponder(); say?("\n"); return true }
    func type(_ k: String) { box.becomeFirstResponder() }
}

// Exercise, Sets, Reps over their boxes
final class ColsCell: SheetCell {
    private let line = UIStackView()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        line.spacing = 8
        pin(line, .init(top: 8, leading: rowSide, bottom: 6, trailing: 44))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        for v in line.arrangedSubviews { v.removeFromSuperview() }
        for (n, i) in x.items.prefix(3).enumerated() {
            let l = label(.footnote, .mSoft)
            l.text = i.t; l.numberOfLines = 1; l.maximumContentSizeCategory = .accessibilityMedium
            if n > 0 { l.textAlignment = .center; l.widthAnchor.constraint(equalToConstant: 52).isActive = true }
            line.addArrangedSubview(l)
        }
    }
}
final class TrioCell: SheetCell, UITextFieldDelegate, Typed {
    private let boxes = [UITextField(), UITextField(), UITextField()], gone = UIButton(type: .system), line = UIStackView()
    private var keys = ["", "", ""]
    private lazy var hints = HintBar { [weak self] name in
        guard let self = self else { return }
        UISelectionFeedbackGenerator().selectionChanged()
        self.boxes[0].text = name; self.sayTo?(self.keys[0], name); self.boxes[1].becomeFirstResponder()
    }
    var names: [String] = []
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        for (n, b) in boxes.enumerated() {
            b.font = .preferredFont(forTextStyle: .body); b.adjustsFontForContentSizeCategory = true; b.textColor = .mInk; b.tintColor = .mLink; b.delegate = self; b.returnKeyType = n == 0 ? .next : .default; b.tag = n
            b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
            if n > 0 { b.textAlignment = .center; b.keyboardType = .numberPad; b.backgroundColor = .mPage; b.layer.cornerRadius = 8; b.layer.cornerCurve = .continuous; b.widthAnchor.constraint(equalToConstant: 52).isActive = true; b.maximumContentSizeCategory = .accessibilityMedium }
            b.addAction(UIAction { [weak self, weak b] _ in guard let self = self, let b = b else { return }; self.sayTo?(self.keys[b.tag], b.text ?? ""); if b.tag == 0 { self.hint() } }, for: .editingChanged)
            line.addArrangedSubview(b)
        }
        boxes[0].autocapitalizationType = .sentences; boxes[0].autocorrectionType = .no
        gone.setImage(UIImage(systemName: "xmark", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote)), for: .normal); gone.tintColor = .mSoft
        gone.widthAnchor.constraint(equalToConstant: 44).isActive = true; gone.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        gone.addAction(UIAction { [weak self] _ in self?.say?(nil) }, for: .touchUpInside)
        line.addArrangedSubview(gone); line.spacing = 8; line.alignment = .center
        pin(line, .init(top: 3, leading: rowSide, bottom: 3, trailing: 0))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        for (n, i) in x.lines.prefix(3).enumerated() {
            let b = boxes[n]
            keys[n] = i.k
            if b.text != i.t && !(b.isFirstResponder && behind) { b.text = i.t }
            b.attributedPlaceholder = NSAttributedString(string: i.ph, attributes: [.foregroundColor: UIColor.mSoft.withAlphaComponent(0.75)])
            b.accessibilityLabel = i.s
        }
        gone.accessibilityLabel = x.t
    }
    private func hint() {
        let q = (boxes[0].text ?? "").trimmingCharacters(in: .whitespaces).lowercased()
        let fit = q.count < 2 ? [] : names.filter { $0.lowercased().contains(q) && $0.lowercased() != q }.sorted { a, b in (a.lowercased().hasPrefix(q) ? 0 : 1, a) < (b.lowercased().hasPrefix(q) ? 0 : 1, b) }
        hints.show(Array(fit.prefix(8)))
        let want: UIView? = fit.isEmpty ? nil : hints
        if boxes[0].inputAccessoryView !== want { boxes[0].inputAccessoryView = want; boxes[0].reloadInputViews() }
    }
    func textFieldDidBeginEditing(_ b: UITextField) { if b.tag > 0 { DispatchQueue.main.async { b.selectAll(nil) } } else { hint() } }
    func textFieldShouldReturn(_ b: UITextField) -> Bool { if b.tag == 0 { boxes[1].becomeFirstResponder() } else { b.resignFirstResponder() }; return true }
    func textField(_ b: UITextField, shouldChangeCharactersIn r: NSRange, replacementString s: String) -> Bool { ((b.text ?? "") as NSString).length - r.length + (s as NSString).length <= [60, 2, 3][b.tag] }
    func type(_ k: String) { (keys.firstIndex(of: k).map { boxes[$0] } ?? boxes[0]).becomeFirstResponder() }
}

// names to tap over the keyboard, as the page's own list did
final class HintBar: UIInputView {
    private let row = UIStackView(), scroll = UIScrollView(), pick: (String) -> Void
    init(pick: @escaping (String) -> Void) {
        self.pick = pick
        super.init(frame: CGRect(x: 0, y: 0, width: 320, height: 48), inputViewStyle: .keyboard)
        scroll.showsHorizontalScrollIndicator = false; row.spacing = 8
        for v in [scroll, row] { v.translatesAutoresizingMaskIntoConstraints = false }
        addSubview(scroll); scroll.addSubview(row)
        NSLayoutConstraint.activate([scroll.topAnchor.constraint(equalTo: topAnchor), scroll.bottomAnchor.constraint(equalTo: bottomAnchor), scroll.leadingAnchor.constraint(equalTo: leadingAnchor), scroll.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     row.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 4), row.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -4), row.leadingAnchor.constraint(equalTo: scroll.contentLayoutGuide.leadingAnchor, constant: 12), row.trailingAnchor.constraint(equalTo: scroll.contentLayoutGuide.trailingAnchor, constant: -12), row.heightAnchor.constraint(equalTo: scroll.frameLayoutGuide.heightAnchor, constant: -8)])
    }
    required init?(coder: NSCoder) { nil }
    func show(_ names: [String]) {
        for v in row.arrangedSubviews { v.removeFromSuperview() }
        for n in names {
            var c = UIButton.Configuration.gray()
            c.title = n; c.cornerStyle = .capsule; c.baseForegroundColor = .mInk; c.contentInsets = .init(top: 8, leading: 14, bottom: 8, trailing: 14)
            row.addArrangedSubview(UIButton(configuration: c, primaryAction: UIAction { [weak self] _ in self?.pick(n) }))
        }
        scroll.contentOffset = .zero
    }
}
