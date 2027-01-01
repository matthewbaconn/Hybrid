import Capacitor
import UIKit

// Apple's own tab bar (Boss, Jan 1, 2027: "the coach and the tab bar" should be iOS too), on iOS 26 and later. The page stays in charge:
// its own bar is still there, unseen, and says where this one goes, which tab is on and when to step aside (appleBar in index.html). A tap
// here presses the page's button. On an older iPhone, or when the page never asks, nothing is drawn and the page shows its own bar.
@objc(MilesetBarPlugin)
public class MilesetBarPlugin: CAPPlugin, CAPBridgedPlugin, UITabBarDelegate {
    public let identifier = "MilesetBarPlugin"
    public let jsName = "MilesetBar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setup", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]
    private var bar: UITabBar?
    private var round: UIButton?
    private var ids: [String] = []
    private var open = CGRect.zero
    private var folded = false
    private var shown = false

    // {tabs: [{id, title, icon: a PNG at three times its size}]} -> {on}
    @objc func setup(_ call: CAPPluginCall) {
        let tabs: [(String, UITabBarItem)] = (call.getArray("tabs") ?? []).enumerated().compactMap { n, item in
            guard let o = item as? JSObject, let id = o["id"] as? String, let title = o["title"] as? String, let src = o["icon"] as? String,
                  let comma = src.firstIndex(of: ","), let data = Data(base64Encoded: String(src[src.index(after: comma)...])),
                  let image = UIImage(data: data, scale: 3) else { return nil }
            return (id, UITabBarItem(title: title, image: image.withRenderingMode(.alwaysTemplate), tag: n))
        }
        DispatchQueue.main.async {
            #if compiler(>=6.2)
            if #available(iOS 26.0, *), !tabs.isEmpty, tabs.count == (call.getArray("tabs") ?? []).count, let page = self.bridge?.webView {
                self.clear()
                let bar = UITabBar()
                bar.items = tabs.map { $0.1 }
                bar.delegate = self
                bar.alpha = 0
                bar.isHidden = true
                page.addSubview(bar)
                var look = UIButton.Configuration.glass()
                look.cornerStyle = .capsule
                look.contentInsets = .zero
                let round = UIButton(configuration: look, primaryAction: UIAction { [weak self] _ in
                    guard let self = self, let n = self.bar?.selectedItem?.tag, self.ids.indices.contains(n) else { return }
                    self.notifyListeners("tap", data: ["tab": self.ids[n]])
                })
                round.accessibilityHint = "Shows all tabs"
                round.alpha = 0
                round.isHidden = true
                page.addSubview(round)
                self.ids = tabs.map { $0.0 }
                self.bar = bar
                self.round = round
                call.resolve(["on": true])
                return
            }
            #endif
            call.resolve(["on": false])
        }
    }

    // {shown, folded, tab, tint, x, y, w, h, now}: the place is the page's own bar, in points
    @objc func sync(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let bar = self.bar, let round = self.round, let page = bar.superview else { call.resolve(["on": false]); return }
            let place = CGRect(x: call.getDouble("x") ?? 0, y: call.getDouble("y") ?? 0, width: call.getDouble("w") ?? 0, height: call.getDouble("h") ?? 0)
            let show = (call.getBool("shown") ?? false) && place.width > 0
            let fold = call.getBool("folded") ?? false
            if let tint = Self.colour(call.getString("tint")) { bar.tintColor = tint; round.tintColor = tint }
            if let id = call.getString("tab"), let n = self.ids.firstIndex(of: id), let item = bar.items?[n] {
                if bar.selectedItem !== item { bar.selectedItem = item }
                round.configuration?.image = item.image?.withTintColor(bar.tintColor, renderingMode: .alwaysOriginal)   // glass draws a plain icon white
                round.accessibilityLabel = item.title
            }
            if place.width > 0 {
                round.frame = CGRect(x: place.minX, y: place.minY, width: place.height, height: place.height)
                if place != self.open { self.open = place; self.fit(bar, to: place) }
            }
            let was = (self.shown, self.folded)
            self.shown = show
            self.folded = fold
            if was != (show, fold) {
                page.bringSubviewToFront(bar)
                page.bringSubviewToFront(round)
                let quick = call.getBool("now") ?? false || (!show && !was.0)
                let time = quick ? 0 : was.0 && show && !UIAccessibility.isReduceMotionEnabled ? 0.42 : 0.16
                self.turn(bar, on: show && !fold, time: time, away: show && fold)
                self.turn(round, on: show && fold, time: time, away: false)
            }
            call.resolve(["on": true])
        }
    }

    @objc func remove(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.clear(); call.resolve() }
    }

    private func clear() {
        bar?.removeFromSuperview()
        round?.removeFromSuperview()
        bar = nil
        round = nil
        open = .zero
        shown = false
        folded = false
    }

    // Folding draws the bar in toward the round button; stepping aside for a sheet is only a quick fade.
    private func turn(_ view: UIView, on: Bool, time: TimeInterval, away: Bool) {
        if on { view.isHidden = false }
        view.isUserInteractionEnabled = on
        let small = CGAffineTransform(translationX: -view.bounds.width * 0.36, y: 0).scaledBy(x: 0.28, y: 0.9)
        let change = {
            view.alpha = on ? 1 : 0
            view.transform = away && !UIAccessibility.isReduceMotionEnabled ? small : .identity
        }
        let done: (Bool) -> Void = { [weak view] _ in if let view = view, !view.isUserInteractionEnabled { view.isHidden = true } }
        if time == 0 { change(); done(true); return }
        UIView.animate(withDuration: time, delay: 0, usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: [.allowUserInteraction, .beginFromCurrentState], animations: change, completion: done)
    }

    // Apple draws the glass inside the bar's own frame, with room under it for the home bar, and how much is Apple's to change: measure it
    // once it's laid out, then grow the frame on each side so that the glass itself sits where the page's bar is. Twice, because the room
    // can change with the frame. Without a measure the bar takes the place as it is.
    private func fit(_ bar: UITabBar, to place: CGRect) {
        let move = bar.transform
        bar.transform = .identity
        bar.frame = place
        for _ in 0..<2 {
            bar.setNeedsLayout()
            bar.layoutIfNeeded()
            guard let glass = bar.subviews.filter({ !$0.isHidden && $0.bounds.width > place.width * 0.5 && $0.frame != bar.bounds }).max(by: { $0.bounds.width < $1.bounds.width })?.frame else { break }
            let all = bar.bounds
            func near(_ n: CGFloat) -> CGFloat { min(40, max(0, n)) }
            let left = near(glass.minX), top = near(glass.minY), right = near(all.maxX - glass.maxX), bottom = near(all.maxY - glass.maxY)
            bar.frame = CGRect(x: place.minX - left, y: place.minY - top, width: place.width + left + right, height: place.height + top + bottom)
        }
        bar.layoutIfNeeded()
        bar.transform = move
    }

    public func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
        guard ids.indices.contains(item.tag) else { return }
        notifyListeners("tap", data: ["tab": ids[item.tag]])
    }

    private static func colour(_ text: String?) -> UIColor? {
        let n = (text ?? "").split(whereSeparator: { !"0123456789.".contains($0) }).compactMap { Double($0) }
        guard n.count >= 3 else { return nil }
        return UIColor(red: n[0] / 255, green: n[1] / 255, blue: n[2] / 255, alpha: 1)
    }
}
