import Capacitor
import UIKit
import WebKit

// Apple's own pages for Settings and what's inside it (Boss, Jan 1, 2027: "native Apple everything it can but don't move everything around").
// The page still draws its screen, unseen, and stays in charge; it sends what is on it (pgSync in index.html) and this shows it as Apple's
// list inside Apple's navigation: the slide, the swipe back, the large title. Under the first page lies a picture of the screen it was
// opened from. Mileset's bar, the + and the coach's line show and work through openings. tests/own_pages.mjs
@objc(MilesetPagesPlugin)
public class MilesetPagesPlugin: CAPPlugin, CAPBridgedPlugin, UINavigationControllerDelegate {
    public let identifier = "MilesetPagesPlugin"
    public let jsName = "MilesetPages"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "update", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "aside", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise)
    ]
    private struct Leaf { let key: String, page: SheetPage }
    private var nav: UINavigationController?
    private var window: HoleView?
    private var leaves: [Leaf] = []
    private var skip = 0   // pages passed on a longer way back: the page walks them too, and nothing moves here
    private var keys: [NSObjectProtocol] = []

    @objc func open(_ call: CAPPluginCall) {
        guard let face = SheetFace(call.jsObjectRepresentation), let key = call.getString("key") else { call.reject("nothing to show"); return }
        let dir = call.getString("dir") ?? "", anim = call.getBool("anim") ?? false, room = Self.room(call)
        DispatchQueue.main.async { self.open(face, key, dir, anim, room, call) }
    }

    private func open(_ face: SheetFace, _ key: String, _ dir: String, _ anim: Bool, _ room: Room, _ call: CAPPluginCall) {
        guard let host = bridge?.viewController, let web = bridge?.webView, web.window != nil else { call.reject("can't show"); return }
        if let nav = nav, let now = nav.transitionCoordinator {   // one slide at a time
            now.animate(alongsideTransition: nil) { [weak self] _ in DispatchQueue.main.async { self?.open(face, key, dir, anim, room, call) } }
            return
        }
        let first = nav == nil
        if first { build(host, web, face, room) }
        guard let nav = nav, let root = nav.viewControllers.first else { call.reject("can't show"); return }
        window?.holes = room.holes
        if let top = leaves.last, top.key == key { top.page.low = room.low; top.page.take(face); call.resolve(); return }   // swiped back to: it is here already
        if skip > 0, dir == "back" { skip -= 1; call.resolve(); return }
        if dir == "back", let n = leaves.lastIndex(where: { $0.key == key }) {
            let page = leaves[n].page
            leaves = Array(leaves.prefix(n + 1))
            page.low = room.low
            page.take(face)
            nav.popToViewController(page, animated: anim)
            call.resolve()
            return
        }
        let page = SheetPage(face: face, page: true)
        page.low = room.low
        page.tell = { [weak self, weak page] k, v in
            page?.sent += 1
            var d: [String: Any] = ["k": k, "key": key, "n": page?.sent ?? 0]
            if let v = v { d["v"] = v }
            self?.notifyListeners("ev", data: d)
        }
        if dir == "fwd" || leaves.isEmpty {
            leaves.append(Leaf(key: key, page: page))
            nav.pushViewController(page, animated: anim)
        } else {
            leaves = [Leaf(key: key, page: page)]
            nav.setViewControllers([root, page], animated: false)
        }
        call.resolve()
    }

    private func build(_ host: UIViewController, _ web: WKWebView, _ face: SheetFace, _ room: Room) {
        let root = UIViewController()
        root.title = face.left?.t
        root.view.backgroundColor = .mPage
        root.view.accessibilityElementsHidden = true
        if let was = web.snapshotView(afterScreenUpdates: false) {
            was.frame = web.bounds
            root.view.addSubview(was)
            for h in room.holes {   // the real bar shows through there
                let v = UIView(frame: h.box.insetBy(dx: -1, dy: -1))
                v.backgroundColor = .mPage
                root.view.addSubview(v)
            }
        }
        let nav = UINavigationController(rootViewController: root)
        nav.delegate = self
        nav.navigationBar.prefersLargeTitles = true
        nav.navigationBar.tintColor = .mInk
        nav.setNavigationBarHidden(true, animated: false)
        host.addChild(nav)
        host.setOverrideTraitCollection(UITraitCollection(userInterfaceLevel: .base), forChild: nav)
        let window = HoleView(frame: web.bounds)
        window.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        nav.view.frame = window.bounds
        nav.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        window.addSubview(nav.view)
        window.holes = room.holes
        web.insertSubview(window, aboveSubview: web.scrollView)   // under Apple's tab bar (MilesetBarPlugin), if that is on
        nav.didMove(toParent: host)
        self.nav = nav
        self.window = window
        let hub = NotificationCenter.default
        keys = [hub.addObserver(forName: UIResponder.keyboardWillShowNotification, object: nil, queue: .main) { [weak self] _ in self?.typing(true) },
                hub.addObserver(forName: UIResponder.keyboardDidHideNotification, object: nil, queue: .main) { [weak self] _ in self?.typing(false) }]
    }
    private func typing(_ on: Bool) {
        guard let top = leaves.last, window?.isHidden == false, bridge?.viewController?.presentedViewController == nil else { return }
        notifyListeners("ev", data: on ? ["k": "keys", "key": top.key, "v": "1"] : ["k": "keys", "key": top.key])
    }

    @objc func update(_ call: CAPPluginCall) {
        guard let face = SheetFace(call.jsObjectRepresentation), let key = call.getString("key") else { call.reject("nothing to show"); return }
        let room = Self.room(call)
        DispatchQueue.main.async {
            guard let leaf = self.leaves.last(where: { $0.key == key }) else { call.reject("not up"); return }
            self.window?.holes = room.holes
            leaf.page.low = room.low
            leaf.page.take(face)
            call.resolve()
        }
    }

    // a slide-up of the page's own comes over this page: the page shows its own version under it for as long
    @objc func aside(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            guard let window = self.window else { call.resolve(); return }
            if on { window.endEditing(true) }
            if !on { window.isHidden = false }
            UIView.animate(withDuration: 0.18, delay: 0, options: [.beginFromCurrentState]) { window.alpha = on ? 0 : 1 } completion: { _ in window.isHidden = window.alpha == 0 }
            call.resolve()
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        let fade = call.getString("how") == "fade"
        DispatchQueue.main.async {
            let window = self.window, nav = self.nav
            self.window = nil
            self.nav = nil
            self.leaves = []
            self.skip = 0
            self.keys.forEach { NotificationCenter.default.removeObserver($0) }
            self.keys = []
            nav?.delegate = nil
            window?.endEditing(true)
            window?.isUserInteractionEnabled = false
            let off = { nav?.willMove(toParent: nil); window?.removeFromSuperview(); nav?.removeFromParent() }
            if fade, !UIAccessibility.isReduceMotionEnabled { UIView.animate(withDuration: 0.2) { window?.alpha = 0 } completion: { _ in off() } } else { off() }
            call.resolve()
        }
    }

    public func navigationController(_ nav: UINavigationController, willShow next: UIViewController, animated: Bool) {
        nav.setNavigationBarHidden(next === nav.viewControllers.first, animated: animated)
    }
    public func navigationController(_ nav: UINavigationController, didShow next: UIViewController, animated: Bool) {
        let gone = leaves.filter { l in !nav.viewControllers.contains { $0 === l.page } }   // Apple's Back or the swipe; what the page asked for is already off the list
        guard !gone.isEmpty else { return }
        leaves.removeAll { l in gone.contains { $0.key == l.key } }
        skip = gone.count - 1
        for l in gone.reversed() { notifyListeners("ev", data: ["k": "back", "key": l.key]) }
    }

    // ---- what shows through ----
    struct Hole: Equatable { let box: CGRect, round: CGFloat }
    struct Room { let holes: [Hole], low: CGFloat }
    static func room(_ call: CAPPluginCall) -> Room {
        let holes: [Hole] = (call.getArray("holes") ?? []).compactMap {
            guard let o = $0 as? JSObject else { return nil }
            func n(_ k: String) -> CGFloat { CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }
            return n("w") > 0 && n("h") > 0 ? Hole(box: CGRect(x: n("x"), y: n("y"), width: n("w"), height: n("h")), round: n("r")) : nil
        }
        return Room(holes: holes, low: CGFloat(call.getDouble("low") ?? 0))
    }
}

final class HoleView: UIView {
    var holes: [MilesetPagesPlugin.Hole] = [] { didSet { if holes != oldValue { cut() } } }
    private let shape = CAShapeLayer()
    override init(frame: CGRect) { super.init(frame: frame); shape.fillRule = .evenOdd; layer.mask = shape; cut() }
    required init?(coder: NSCoder) { nil }
    override func layoutSubviews() { super.layoutSubviews(); cut() }
    private func cut() {
        let all = UIBezierPath(rect: bounds)
        for h in holes { all.append(UIBezierPath(roundedRect: h.box, cornerRadius: min(h.round, min(h.box.width, h.box.height) / 2))) }
        CATransaction.begin(); CATransaction.setDisableActions(true)
        shape.frame = bounds; shape.path = all.cgPath
        CATransaction.commit()
    }
    override func point(inside p: CGPoint, with event: UIEvent?) -> Bool { super.point(inside: p, with: event) && !holes.contains { $0.box.contains(p) } }
}

// ---- the rows only pages have ----
// a paragraph, with its bold words and its links
final class TextCell: SheetCell, UITextViewDelegate {
    private let box = UITextView()
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        box.isEditable = false; box.isScrollEnabled = false; box.backgroundColor = .clear; box.textContainerInset = .zero; box.textContainer.lineFragmentPadding = 0; box.delegate = self
        box.adjustsFontForContentSizeCategory = true
        box.linkTextAttributes = [.foregroundColor: UIColor.mLink]
        pin(box, .init(top: 12, leading: 16, bottom: 12, trailing: 16))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        let all = NSMutableAttributedString(), body = UIFont.preferredFont(forTextStyle: .subheadline), look = NSMutableParagraphStyle()
        look.lineSpacing = 2
        if x.lines.first?.t.hasPrefix("•") == true { look.headIndent = ("•  " as NSString).size(withAttributes: [.font: body]).width }
        for (n, l) in x.lines.enumerated() {
            var a: [NSAttributedString.Key: Any] = [.font: l.on ? UIFontMetrics(forTextStyle: .subheadline).scaledFont(for: .systemFont(ofSize: 15, weight: .semibold)) : body, .foregroundColor: UIColor.mInk, .paragraphStyle: look]
            if !l.k.isEmpty { a[.link] = URL(string: "mileset-row:\(n)") }
            all.append(NSAttributedString(string: l.t, attributes: a))
        }
        links = x.lines
        box.attributedText = all
    }
    private var links: [SheetItem] = []
    func textView(_ t: UITextView, shouldInteractWith url: URL, in range: NSRange, interaction: UITextItemInteraction) -> Bool {
        if interaction == .invokeDefaultAction, let n = Int(url.absoluteString.dropFirst("mileset-row:".count)), links.indices.contains(n) { sayTo?(links[n].k, nil) }
        return false
    }
}

extension SheetPics {
    // a brand's logo, a member's picture or their letters
    static func tile(_ x: SheetRow, _ traits: UITraitCollection) -> UIImage? {
        guard !x.pic.isEmpty || !x.face.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        let side: CGFloat = x.ring ? 56 : 36, all = CGRect(x: 0, y: 0, width: side, height: side)
        return UIGraphicsImageRenderer(size: all.size).image { _ in
            UIBezierPath(roundedRect: all, cornerRadius: x.ring ? side / 2 : 9).addClip()
            UIColor.mDown.resolvedColor(with: traits).setFill()
            UIRectFill(all)
            if let pic = read(x.pic) { pic.draw(in: all); return }
            let text = NSAttributedString(string: x.face, attributes: [.font: UIFont.systemFont(ofSize: side * 0.4, weight: .semibold), .foregroundColor: UIColor.mInk.resolvedColor(with: traits)]), size = text.size()
            text.draw(at: CGPoint(x: (side - size.width) / 2, y: (side - size.height) / 2))
        }.withRenderingMode(.alwaysOriginal)
    }
}
