import UIKit
import WebKit

// Mileset Pro in Apple's own slide-up (Boss, Jan 1, 2027): the same words, picture, two plans and buttons as the page's, in the page's order.
// The button, what it costs and Keep Free stay in reach at the bottom. Free and Pro side by side opens as a next page with Apple's Back.
// The page says what is on it and does what is tapped (shPay in index.html); buying itself stays in MilesetStoreKit.
final class PayPage: UIViewController, UIAdaptivePresentationControllerDelegate, UINavigationControllerDelegate, FacePage {
    private var face: SheetFace
    private weak var web: WKWebView?
    private let scroll = UIScrollView(), stack = UIStackView(), dock = PayDock(), head = PayHead(), foot = PayFoot()
    private var kept: [String: PayRow] = [:]
    private var ids: [String] = []
    private var rows: [String: SheetRow] = [:]
    private var all: PayAllPage?
    var sent = 0
    var tell: ((String, String?) -> Void)?
    var gone: (() -> Void)?

    init(face: SheetFace, web: WKWebView?) { self.face = face; self.web = web; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .mPage
        navigationController?.delegate = self
        navigationItem.backButtonTitle = "Back"
        scroll.alwaysBounceVertical = true
        stack.axis = .vertical; stack.spacing = 18
        dock.put(in: view, over: scroll)
        scroll.addSubview(stack)
        stack.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([stack.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 30), stack.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -16),
                                     stack.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor, constant: 20), stack.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor, constant: -20)])
        let say: (String) -> Void = { [weak self] k in self?.tell?(k, nil) }
        dock.say = say; foot.say = say
        draw(nil)
    }

    func take(_ next: SheetFace) {
        let was = face
        face = next
        guard isViewLoaded else { return }
        draw(was)
        if !next.flash.isEmpty, next.flash != was.flash { (navigationController?.topViewController ?? self).flash(next.flash) }
    }
    private func draw(_ was: SheetFace?) {
        head.draw(face); foot.draw(face); dock.draw(face)
        let list = face.parts.flatMap { $0.rows }, now = list.map { $0.id }
        if now != ids {
            ids = now
            for v in stack.arrangedSubviews { v.removeFromSuperview() }
            stack.addArrangedSubview(head)
            kept = kept.filter { now.contains($0.key) }
            for x in list {
                let v = kept[x.id] ?? make(x)
                kept[x.id] = v
                v.say = { [weak self] k in self?.tell?(k, nil) }
                stack.addArrangedSubview(v)
                if x.kind == "tick" { stack.setCustomSpacing(8, after: v) }
            }
            if let last = list.last(where: { $0.kind == "tick" }), let v = kept[last.id] { stack.setCustomSpacing(20, after: v) }
            if let more = list.last(where: { $0.kind == "plans" || $0.kind == "fail" }), let v = kept[more.id] { stack.setCustomSpacing(4, after: v) }
            if let more = list.last(where: { $0.kind == "more" }), let v = kept[more.id] { stack.setCustomSpacing(6, after: v) }
            stack.addArrangedSubview(foot)
        }
        for x in list where rows[x.id] != x { kept[x.id]?.draw(x) }
        rows = Dictionary(list.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        // Free and Pro side by side: Apple's next page, which slides in and goes back by swiping
        guard let nav = navigationController else { return }
        if face.view == "all" {
            if let a = all { a.take(face) } else {
                let a = PayAllPage(face: face)
                a.tell = { [weak self] k in self?.tell?(k, nil) }
                all = a
                nav.pushViewController(a, animated: true)
            }
        } else if all != nil {
            all = nil
            if nav.topViewController !== self { nav.popToViewController(self, animated: true) }
        }
    }
    private func make(_ x: SheetRow) -> PayRow {
        switch x.kind {
        case "road": return PayRoad()
        case "score": return PayScore()
        case "draw": return PayDraw(web)
        case "plans": return PayPlans()
        case "fail": return PayFail()
        case "more": return PayMore()
        default: return PayTick()
        }
    }
    func navigationController(_ nav: UINavigationController, willShow page: UIViewController, animated: Bool) { nav.setNavigationBarHidden(page === self, animated: animated) }
    func navigationController(_ nav: UINavigationController, didShow page: UIViewController, animated: Bool) {
        guard page === self, all != nil else { return }   // went back with Apple's button or a swipe: the page goes back too
        all = nil
        if let b = face.back { tell?(b.k, nil) }
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { gone?() }
    func presentationControllerWillDismiss(_ presentationController: UIPresentationController) { onLeaving(presentationController) { [weak self] in self?.gone?() } }
}

class PayRow: UIView {
    var say: ((String) -> Void)?
    func draw(_ x: SheetRow) {}
    func fill(_ v: UIView, _ i: UIEdgeInsets = .zero) {
        v.translatesAutoresizingMaskIntoConstraints = false
        addSubview(v)
        NSLayoutConstraint.activate([v.topAnchor.constraint(equalTo: topAnchor, constant: i.top), v.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -i.bottom), v.leadingAnchor.constraint(equalTo: leadingAnchor, constant: i.left), v.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -i.right)])
    }
}
private func words(_ size: CGFloat, _ weight: UIFont.Weight, _ style: UIFont.TextStyle, _ color: UIColor = .mInk) -> UILabel {
    let l = UILabel()
    l.font = UIFontMetrics(forTextStyle: style).scaledFont(for: .systemFont(ofSize: size, weight: weight)); l.adjustsFontForContentSizeCategory = true; l.textColor = color; l.numberOfLines = 0
    return l
}

final class PayHead: PayRow {
    private let over = words(13, .semibold, .footnote, .mLink), title = words(28, .bold, .title1), sub = words(17, .regular, .body, .mSoft)
    init() {
        super.init(frame: .zero)
        let s = UIStackView(arrangedSubviews: [over, title, sub])
        s.axis = .vertical; s.spacing = 6
        title.accessibilityTraits = .header
        fill(s)
    }
    required init?(coder: NSCoder) { nil }
    func draw(_ f: SheetFace) {
        over.text = f.over; over.isHidden = f.over.isEmpty; title.text = f.title; sub.text = f.sub; sub.isHidden = f.sub.isEmpty
    }
}

final class PayTick: PayRow {
    private let l = words(15, .regular, .subheadline), mark = UIImageView(image: UIImage(systemName: "checkmark", withConfiguration: UIImage.SymbolConfiguration(textStyle: .subheadline).applying(UIImage.SymbolConfiguration(weight: .semibold))))
    init() {
        super.init(frame: .zero)
        mark.tintColor = .mInk; mark.setContentHuggingPriority(.required, for: .horizontal); mark.setContentCompressionResistancePriority(.required, for: .horizontal)
        let s = UIStackView(arrangedSubviews: [mark, l])
        s.spacing = 10; s.alignment = .firstBaseline
        fill(s)
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) { l.text = x.t }
}

// their own plan as a road: one bar a week, up to the race
final class PayRoad: PayRow {
    private let bars = UIStackView(), low = UIView(), now = words(13, .medium, .footnote, .mSoft), last = words(13, .semibold, .footnote)
    private var high: [CGFloat] = [], risen = false
    private var at: CGFloat = 0
    init() {
        super.init(frame: .zero)
        bars.alignment = .bottom; bars.distribution = .fillEqually
        for v in [bars, low] { v.translatesAutoresizingMaskIntoConstraints = false; addSubview(v) }
        for l in [now, last] { l.numberOfLines = 1; low.addSubview(l) }
        last.textAlignment = .right
        NSLayoutConstraint.activate([bars.topAnchor.constraint(equalTo: topAnchor), bars.leadingAnchor.constraint(equalTo: leadingAnchor), bars.trailingAnchor.constraint(equalTo: trailingAnchor), bars.heightAnchor.constraint(equalToConstant: 148),
                                     low.topAnchor.constraint(equalTo: bars.bottomAnchor, constant: 8), low.leadingAnchor.constraint(equalTo: leadingAnchor), low.trailingAnchor.constraint(equalTo: trailingAnchor), low.bottomAnchor.constraint(equalTo: bottomAnchor)])
        tall = low.heightAnchor.constraint(equalToConstant: 18); tall.isActive = true
        isAccessibilityElement = true; accessibilityTraits = .image
    }
    required init?(coder: NSCoder) { nil }
    private var tall: NSLayoutConstraint!
    override func draw(_ x: SheetRow) {
        accessibilityLabel = x.s
        bars.spacing = x.items.count > 24 ? 2 : 5
        for v in bars.arrangedSubviews { v.removeFromSuperview() }
        for i in x.items {
            let b = UIView()
            b.backgroundColor = i.s == "nw" ? .mInk : i.s == "rc" ? .mRed : i.s == "dn" ? UIColor.mMark.withAlphaComponent(0.5) : .mMark
            b.layer.cornerRadius = 4; b.layer.cornerCurve = .continuous
            bars.addArrangedSubview(b)
            b.heightAnchor.constraint(equalTo: bars.heightAnchor, multiplier: max(0.02, min(1, CGFloat(Double(i.t) ?? 0) / 100))).isActive = true
        }
        last.text = x.lines.last?.t
        now.text = x.lines.count > 1 ? x.lines[0].t : ""
        at = CGFloat(Double(x.lines.first?.k ?? "") ?? 0) / 100
        setNeedsLayout()
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        let a = now.intrinsicContentSize, b = last.intrinsicContentSize, h = max(a.height, b.height, 16), x = min(at * bounds.width, max(0, bounds.width - b.width - a.width - 12))
        if tall.constant != h { tall.constant = h }
        now.frame = CGRect(x: x, y: 0, width: min(a.width, bounds.width), height: h)
        last.frame = CGRect(x: max(0, bounds.width - b.width), y: 0, width: min(b.width, bounds.width), height: h)
        now.isHidden = a.width + b.width + 12 > bounds.width
    }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        guard window != nil, !risen else { return }
        risen = true
        guard !UIAccessibility.isReduceMotionEnabled else { return }
        layoutIfNeeded()
        let n = max(1, bars.arrangedSubviews.count)
        for (i, b) in bars.arrangedSubviews.enumerated() {
            let h = b.bounds.height
            b.transform = CGAffineTransform(translationX: 0, y: h / 2).scaledBy(x: 1, y: 0.01)
            UIView.animate(withDuration: 0.62, delay: 0.24 + 0.34 * Double(i) / Double(n), usingSpringWithDamping: 0.9, initialSpringVelocity: 0, options: []) { b.transform = .identity }
        }
    }
}

// what Pro does on a tired day: a score to drag and their own next workout that changes with it
final class PayScore: PayRow {
    private let name = words(13, .semibold, .footnote, .mSoft), score = words(44, .bold, .largeTitle), when = words(13, .semibold, .footnote, .mSoft), amount = words(44, .bold, .largeTitle), kind = words(15, .semibold, .subheadline), more = words(15, .regular, .subheadline, .mSoft)
    private let hint = words(13, .medium, .footnote, .mSoft), said = words(15, .semibold, .subheadline), src = words(13, .regular, .footnote, .mSoft), bar = UISlider(), zones = UIStackView()
    private var x: SheetRow?, level = -1, used = false, tick: CADisplayLink?, began: CFTimeInterval = 0, shown: Double = 0
    init() {
        super.init(frame: .zero)
        for l in [score, amount] { l.font = UIFontMetrics(forTextStyle: .largeTitle).scaledFont(for: .monospacedDigitSystemFont(ofSize: 44, weight: .bold), maximumPointSize: 64); l.numberOfLines = 1; l.adjustsFontSizeToFitWidth = true; l.minimumScaleFactor = 0.5 }
        let a = UIStackView(arrangedSubviews: [name, score]), b = UIStackView(arrangedSubviews: [when, amount, kind, more]), two = UIStackView(arrangedSubviews: [a, b])
        for s in [a, b] { s.axis = .vertical }
        two.alignment = .top; two.spacing = 18
        a.widthAnchor.constraint(equalTo: two.widthAnchor, multiplier: 0.36).isActive = true
        for (c, w) in [(UIColor.mCrit, 0.5), (UIColor.mWarn, 0.2), (UIColor.mGood, 0.3)] as [(UIColor, CGFloat)] {
            let z = UIView()
            z.backgroundColor = c; z.layer.cornerRadius = 3; zones.addArrangedSubview(z)
            let wide = z.widthAnchor.constraint(equalTo: zones.widthAnchor, multiplier: w, constant: -2)
            wide.priority = .init(900); wide.isActive = true
        }
        zones.spacing = 3; zones.isUserInteractionEnabled = false
        bar.minimumValue = 5; bar.maximumValue = 98; bar.minimumTrackTintColor = .clear; bar.maximumTrackTintColor = .clear
        bar.setMinimumTrackImage(UIImage(), for: .normal); bar.setMaximumTrackImage(UIImage(), for: .normal)
        bar.accessibilityLabel = "Try a recovery score"
        bar.addAction(UIAction { [weak self] _ in self?.touch() }, for: .valueChanged)
        let track = UIView()
        for v in [zones, bar] { v.translatesAutoresizingMaskIntoConstraints = false; track.addSubview(v) }
        NSLayoutConstraint.activate([track.heightAnchor.constraint(equalToConstant: 44), zones.heightAnchor.constraint(equalToConstant: 6), zones.centerYAnchor.constraint(equalTo: track.centerYAnchor), zones.leadingAnchor.constraint(equalTo: track.leadingAnchor), zones.trailingAnchor.constraint(equalTo: track.trailingAnchor),
                                     bar.centerYAnchor.constraint(equalTo: track.centerYAnchor), bar.leadingAnchor.constraint(equalTo: track.leadingAnchor), bar.trailingAnchor.constraint(equalTo: track.trailingAnchor)])
        let all = UIStackView(arrangedSubviews: [two, hint, track, said, src])
        all.axis = .vertical; all.spacing = 4; all.setCustomSpacing(10, after: two)
        hint.isAccessibilityElement = false
        fill(all)
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        guard x.items.count == 3 else { return }
        let first = self.x == nil
        self.x = x
        name.text = "Recovery"; when.text = x.o; hint.text = x.t; src.text = x.s; src.isHidden = x.s.isEmpty
        if first { shown = UIAccessibility.isReduceMotionEnabled ? low : 82; level = -1 }
        show(shown, feel: false)
    }
    private var low: Double { Double(x?.v ?? "") ?? 38 }
    private func show(_ v: Double, feel: Bool) {
        guard let x = x else { return }
        shown = v
        bar.value = Float(v); score.text = String(Int(v.rounded()))
        bar.accessibilityValue = score.text
        let n = v >= 69.5 ? 0 : v >= 49.5 ? 1 : 2
        name.text = !used && x.on && Int(v.rounded()) == Int(low) ? "Your recovery" : "Recovery"
        guard n != level else { return }
        level = n
        if feel { UISelectionFeedbackGenerator().selectionChanged() }
        let l = x.items[n], all = NSMutableAttributedString(string: l.k, attributes: [.font: amount.font as Any])
        all.append(NSAttributedString(string: " " + x.u, attributes: [.font: UIFontMetrics(forTextStyle: .title2).scaledFont(for: .systemFont(ofSize: 22, weight: .bold), maximumPointSize: 32)]))
        let set = { self.amount.attributedText = all; self.kind.text = l.t; self.more.text = l.s.isEmpty ? " " : l.s; self.said.text = l.ph }
        if window == nil || UIAccessibility.isReduceMotionEnabled { set() } else { for v in [amount, kind, more, said] { UIView.transition(with: v, duration: 0.18, options: [.transitionCrossDissolve, .allowUserInteraction], animations: {}) }; set() }
        score.textColor = [UIColor.mGoodT, .mWarnT, .mCritT][n]
        for (i, z) in zones.arrangedSubviews.enumerated() { z.alpha = i == 2 - n ? 1 : 0.35 }
    }
    private func touch() {
        stop()
        if !used { used = true; UIView.animate(withDuration: 0.25) { self.hint.alpha = 0 } }
        show(Double(bar.value), feel: true)
    }
    // plays once by itself, from a good day down to a tired one, and stops the moment it's touched
    override func didMoveToWindow() {
        super.didMoveToWindow()
        if window == nil { stop(); return }
        guard !used, tick == nil, began == 0, !UIAccessibility.isReduceMotionEnabled else { return }
        let t = CADisplayLink(target: self, selector: #selector(step))
        t.add(to: .main, forMode: .common)
        tick = t
    }
    @objc private func step(_ t: CADisplayLink) {
        if began == 0 { began = t.timestamp }
        let p = max(0, min(1, (t.timestamp - began - 1.1) / 1.7)), e = p < 0.5 ? 2 * p * p : 1 - pow(2 - 2 * p, 2) / 2
        show(82 - (82 - low) * e, feel: false)
        if p >= 1 { stop() }
    }
    private func stop() { tick?.invalidate(); tick = nil }
}

// one of the page's small drawings, shown as it is: it only shows, nothing in it is tapped
final class PayDraw: PayRow, WKNavigationDelegate {
    private var pic: WKWebView?
    private weak var web: WKWebView?
    private var tall: NSLayoutConstraint!
    init(_ web: WKWebView?) {
        self.web = web
        super.init(frame: .zero)
        tall = heightAnchor.constraint(equalToConstant: 120); tall.isActive = true
        isUserInteractionEnabled = false
        let set = WKWebViewConfiguration()
        set.defaultWebpagePreferences.allowsContentJavaScript = false
        if let s = web?.url?.scheme, let h = web?.configuration.urlSchemeHandler(forURLScheme: s) { set.setURLSchemeHandler(h, forURLScheme: s) }   // the app's own letters and pictures
        let p = WKWebView(frame: .zero, configuration: set)
        p.isOpaque = false; p.backgroundColor = .clear; p.scrollView.backgroundColor = .clear; p.scrollView.isScrollEnabled = false; p.scrollView.contentInsetAdjustmentBehavior = .never; p.navigationDelegate = self; p.alpha = 0
        pic = p
        fill(p)
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        tall.constant = max(20, CGFloat(Double(x.v) ?? 120))
        pic?.loadHTMLString(x.src, baseURL: web?.url)
    }
    func webView(_ v: WKWebView, didFinish navigation: WKNavigation!) {
        v.evaluateJavaScript("document.body.firstElementChild.getBoundingClientRect().height") { [weak self] h, _ in
            if let h = h as? Double, h > 0 { self?.tall.constant = ceil(h) }
            UIView.animate(withDuration: 0.2) { v.alpha = 1 }
        }
    }
}

// the two plans, side by side; under each other when the letters are very large
final class PayPlans: PayRow {
    private let line = UIStackView()
    private var cards: [PayCard] = []
    init() {
        super.init(frame: .zero)
        line.spacing = 10; line.distribution = .fillEqually
        fill(line)
        turn()
    }
    required init?(coder: NSCoder) { nil }
    private func turn() { line.axis = traitCollection.preferredContentSizeCategory.isAccessibilityCategory ? .vertical : .horizontal }
    override func traitCollectionDidChange(_ was: UITraitCollection?) { super.traitCollectionDidChange(was); turn() }
    override func draw(_ x: SheetRow) {
        accessibilityContainerType = .semanticGroup; accessibilityLabel = x.t
        if cards.count != x.items.count {
            for c in cards { c.removeFromSuperview() }
            cards = x.items.map { _ in PayCard() }
            for c in cards { line.addArrangedSubview(c) }
        }
        for (c, i) in zip(cards, x.items) {
            c.draw(i)
            c.tap = { [weak self] in guard !i.on else { return }; UISelectionFeedbackGenerator().selectionChanged(); self?.say?(i.k) }
        }
    }
}
final class PayCard: UIControl {
    var tap: (() -> Void)?
    private let name = words(15, .semibold, .subheadline), price = words(22, .bold, .title2), sub = words(13, .regular, .footnote, .mSoft), ring = UIImageView()
    init() {
        super.init(frame: .zero)
        backgroundColor = .mCard; layer.cornerRadius = 20; layer.cornerCurve = .continuous
        ring.setContentHuggingPriority(.required, for: .horizontal); ring.setContentCompressionResistancePriority(.required, for: .horizontal)
        let top = UIStackView(arrangedSubviews: [name, ring]), all = UIStackView(arrangedSubviews: [top, price, sub, UIView()])
        top.alignment = .center
        all.axis = .vertical; all.spacing = 3; all.isUserInteractionEnabled = false; all.translatesAutoresizingMaskIntoConstraints = false
        addSubview(all)
        NSLayoutConstraint.activate([all.topAnchor.constraint(equalTo: topAnchor, constant: 13), all.bottomAnchor.constraint(equalTo: bottomAnchor, constant: -11), all.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 14), all.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -14), heightAnchor.constraint(greaterThanOrEqualToConstant: 96)])
        isAccessibilityElement = true
        addAction(UIAction { [weak self] _ in self?.tap?() }, for: .touchUpInside)
    }
    required init?(coder: NSCoder) { nil }
    private var on = false
    func draw(_ i: SheetItem) {
        on = i.on
        name.text = i.t; sub.text = i.s
        let p = i.ph.components(separatedBy: "\n"), all = NSMutableAttributedString(string: p[0], attributes: [.font: price.font as Any, .foregroundColor: UIColor.mInk])
        if p.count > 1 { all.append(NSAttributedString(string: " " + p[1], attributes: [.font: UIFont.preferredFont(forTextStyle: .footnote), .foregroundColor: UIColor.mSoft])) }
        price.attributedText = all
        ring.image = UIImage(systemName: on ? "checkmark.circle.fill" : "circle", withConfiguration: UIImage.SymbolConfiguration(textStyle: .title3))
        ring.tintColor = on ? .mInk : .mSoft
        edge()
        accessibilityLabel = [i.t, i.ph.replacingOccurrences(of: "\n", with: " "), i.s].filter { !$0.isEmpty }.joined(separator: ", ")
        accessibilityTraits = on ? [.button, .selected] : .button
    }
    private func edge() { layer.borderWidth = on ? 2 : 0; layer.borderColor = UIColor.mInk.resolvedColor(with: traitCollection).cgColor }
    override func traitCollectionDidChange(_ was: UITraitCollection?) { super.traitCollectionDidChange(was); edge() }
    override var isHighlighted: Bool { didSet { UIView.animate(withDuration: 0.15, delay: 0, options: [.allowUserInteraction, .beginFromCurrentState]) { self.transform = self.isHighlighted ? CGAffineTransform(scaleX: 0.97, y: 0.97) : .identity } } }
}

final class PayFail: PayRow {
    private let l = words(15, .regular, .subheadline), again = UIButton(type: .system)
    private var k = ""
    init() {
        super.init(frame: .zero)
        backgroundColor = .mCard; layer.cornerRadius = 20; layer.cornerCurve = .continuous
        again.addAction(UIAction { [weak self] _ in if let s = self { s.say?(s.k) } }, for: .touchUpInside)
        again.setContentHuggingPriority(.required, for: .horizontal); again.setContentCompressionResistancePriority(.required, for: .horizontal)
        again.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        let s = UIStackView(arrangedSubviews: [l, again])
        s.spacing = 12; s.alignment = .center
        fill(s, UIEdgeInsets(top: 4, left: 14, bottom: 4, right: 14))
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        l.text = x.t; k = x.items.first?.k ?? ""
        var c = UIButton.Configuration.plain()
        c.attributedTitle = AttributedString(x.items.first?.t ?? "", attributes: .init([.font: UIFont.preferredFont(forTextStyle: .headline)])); c.baseForegroundColor = .mLink; c.contentInsets = .zero
        again.configuration = c
    }
}

final class PayMore: PayRow {   // Compare Free and Pro
    private let b = UIButton(type: .system)
    private var k = ""
    init() {
        super.init(frame: .zero)
        b.addAction(UIAction { [weak self] _ in if let s = self { s.say?(s.k) } }, for: .touchUpInside)
        b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        fill(b)
    }
    required init?(coder: NSCoder) { nil }
    override func draw(_ x: SheetRow) {
        k = x.k
        var c = UIButton.Configuration.plain()
        c.attributedTitle = AttributedString(x.t, attributes: .init([.font: UIFontMetrics(forTextStyle: .subheadline).scaledFont(for: .systemFont(ofSize: 15, weight: .semibold))]))
        c.image = UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote, scale: .small)); c.imagePlacement = .trailing; c.imagePadding = 6
        c.baseForegroundColor = .mInk
        b.configuration = c
    }
}

final class PayFoot: PayRow {   // how Apple charges, and the three links under it
    private let l = words(12, .regular, .caption1, .mSoft), line = UIStackView()
    private var keys: [String] = []
    init() {
        super.init(frame: .zero)
        l.textAlignment = .center
        line.axis = .vertical; line.spacing = 0
        let s = UIStackView(arrangedSubviews: [l, line])
        s.axis = .vertical; s.spacing = 4
        fill(s)
    }
    required init?(coder: NSCoder) { nil }
    func draw(_ f: SheetFace) {
        l.text = f.foot; l.isHidden = f.foot.isEmpty
        let now = f.links.map { $0.k + $0.t }
        guard now != keys else { return }
        keys = now
        for v in line.arrangedSubviews { v.removeFromSuperview() }
        // two to a line, as they don't all fit next to each other
        for at in stride(from: 0, to: f.links.count, by: 2) {
            let pair = UIStackView()
            pair.spacing = 18; pair.alignment = .center
            for i in f.links[at..<min(at + 2, f.links.count)] {
                let b = UIButton(type: .system)
                var c = UIButton.Configuration.plain()
                c.attributedTitle = AttributedString(i.t, attributes: .init([.font: UIFontMetrics(forTextStyle: .footnote).scaledFont(for: .systemFont(ofSize: 13, weight: .medium))])); c.baseForegroundColor = .mInk; c.contentInsets = .init(top: 8, leading: 0, bottom: 8, trailing: 0)
                b.configuration = c
                b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
                b.addAction(UIAction { [weak self] _ in self?.say?(i.k) }, for: .touchUpInside)
                pair.addArrangedSubview(b)
            }
            let mid = UIStackView(arrangedSubviews: [pair])
            mid.axis = .vertical; mid.alignment = .center
            line.addArrangedSubview(mid)
        }
    }
}

// what stays in reach: the button, what it costs, and Keep Free
final class PayDock: UIView {
    var say: ((String) -> Void)?
    private let go = UIButton(type: .system), no = UIButton(type: .system), sum = words(13, .regular, .footnote, .mSoft), glass = UIVisualEffectView(effect: UIBlurEffect(style: .systemChromeMaterial)), edge = UIView()
    private var goKey = "", noKey = ""
    init() {
        super.init(frame: .zero)
        sum.textAlignment = .center
        go.addAction(UIAction { [weak self] _ in if let s = self { UIImpactFeedbackGenerator(style: .medium).impactOccurred(); s.say?(s.goKey) } }, for: .touchUpInside)
        no.addAction(UIAction { [weak self] _ in if let s = self { s.say?(s.noKey) } }, for: .touchUpInside)
        go.heightAnchor.constraint(greaterThanOrEqualToConstant: 50).isActive = true
        no.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        edge.backgroundColor = UIColor.mSoft.withAlphaComponent(0.25)
        let s = UIStackView(arrangedSubviews: [go, sum, no])
        s.axis = .vertical; s.spacing = 8; s.setCustomSpacing(2, after: sum)
        for v in [glass, edge, s] { v.translatesAutoresizingMaskIntoConstraints = false; addSubview(v) }
        NSLayoutConstraint.activate([glass.topAnchor.constraint(equalTo: topAnchor), glass.bottomAnchor.constraint(equalTo: bottomAnchor), glass.leadingAnchor.constraint(equalTo: leadingAnchor), glass.trailingAnchor.constraint(equalTo: trailingAnchor),
                                     edge.topAnchor.constraint(equalTo: topAnchor), edge.leadingAnchor.constraint(equalTo: leadingAnchor), edge.trailingAnchor.constraint(equalTo: trailingAnchor), edge.heightAnchor.constraint(equalToConstant: 0.5),
                                     s.topAnchor.constraint(equalTo: topAnchor, constant: 12), s.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor, constant: -2), s.leadingAnchor.constraint(equalTo: leadingAnchor, constant: 20), s.trailingAnchor.constraint(equalTo: trailingAnchor, constant: -20)])
    }
    required init?(coder: NSCoder) { nil }
    private weak var under: UIScrollView?
    func put(in view: UIView, over scroll: UIScrollView) {
        under = scroll
        for v in [scroll, self] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        NSLayoutConstraint.activate([scroll.topAnchor.constraint(equalTo: view.topAnchor), scroll.bottomAnchor.constraint(equalTo: view.bottomAnchor), scroll.leadingAnchor.constraint(equalTo: view.leadingAnchor), scroll.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                                     leadingAnchor.constraint(equalTo: view.leadingAnchor), trailingAnchor.constraint(equalTo: view.trailingAnchor), bottomAnchor.constraint(equalTo: view.bottomAnchor)])
    }
    override func layoutSubviews() {
        super.layoutSubviews()
        guard let u = under else { return }
        let h = bounds.height - safeAreaInsets.bottom
        if u.contentInset.bottom != h { u.contentInset.bottom = h; u.verticalScrollIndicatorInsets.bottom = h }
    }
    func draw(_ f: SheetFace) {
        guard let g = f.right else { return }
        goKey = g.k; noKey = f.left?.k ?? ""
        var c = UIButton.Configuration.filled()
        c.cornerStyle = .capsule; c.title = g.t; c.baseBackgroundColor = .mRed; c.baseForegroundColor = .white; c.showsActivityIndicator = f.busy; c.imagePadding = 8
        c.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .headline); return a }
        go.configuration = c; go.isEnabled = !g.off
        let all = NSMutableAttributedString(string: f.sum, attributes: [.font: sum.font as Any, .foregroundColor: UIColor.mSoft])
        if let r = f.sum.range(of: f.sumb), !f.sumb.isEmpty { all.addAttributes([.font: UIFontMetrics(forTextStyle: .footnote).scaledFont(for: .systemFont(ofSize: 13, weight: .semibold)), .foregroundColor: UIColor.mInk], range: NSRange(r, in: f.sum)) }
        if sum.attributedText?.string != f.sum, sum.window != nil { UIAccessibility.post(notification: .announcement, argument: f.sum) }
        sum.attributedText = all; sum.isHidden = f.sum.isEmpty
        no.isHidden = f.left == nil
        var n = UIButton.Configuration.plain()
        n.title = f.left?.t; n.baseForegroundColor = .mInk
        n.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .headline); return a }
        no.configuration = n
    }
}

// Free and Pro side by side
final class PayAllPage: UIViewController {
    private var face: SheetFace
    private let scroll = UIScrollView(), dock = PayDock(), stack = UIStackView()
    var tell: ((String) -> Void)?
    init(face: SheetFace) { self.face = face; super.init(nibName: nil, bundle: nil); title = face.all?.head }
    required init?(coder: NSCoder) { nil }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .mPage
        let bar = UINavigationBarAppearance()
        bar.configureWithDefaultBackground(); bar.backgroundColor = .mPage; bar.shadowColor = .clear; bar.titleTextAttributes = [.foregroundColor: UIColor.mInk]
        navigationItem.standardAppearance = bar; navigationItem.scrollEdgeAppearance = bar
        navigationController?.navigationBar.tintColor = .mInk
        dock.put(in: view, over: scroll)
        dock.say = { [weak self] k in self?.tell?(k) }
        let card = UIView(), also = words(13, .regular, .footnote, .mSoft), pro = UIView()
        card.backgroundColor = .mCard; card.layer.cornerRadius = 20; card.layer.cornerCurve = .continuous
        pro.backgroundColor = .mDown; pro.layer.cornerRadius = 12; pro.layer.cornerCurve = .continuous
        also.text = face.all?.foot
        stack.axis = .vertical
        let out = UIStackView(arrangedSubviews: [card, also])
        out.axis = .vertical; out.spacing = 10
        for v in [pro, stack] { v.translatesAutoresizingMaskIntoConstraints = false; card.addSubview(v) }
        out.translatesAutoresizingMaskIntoConstraints = false; scroll.addSubview(out)
        NSLayoutConstraint.activate([out.topAnchor.constraint(equalTo: scroll.contentLayoutGuide.topAnchor, constant: 12), out.bottomAnchor.constraint(equalTo: scroll.contentLayoutGuide.bottomAnchor, constant: -16), out.leadingAnchor.constraint(equalTo: scroll.frameLayoutGuide.leadingAnchor, constant: 16), out.trailingAnchor.constraint(equalTo: scroll.frameLayoutGuide.trailingAnchor, constant: -16),
                                     stack.topAnchor.constraint(equalTo: card.topAnchor, constant: 6), stack.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -6), stack.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14), stack.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -6),
                                     pro.topAnchor.constraint(equalTo: stack.topAnchor), pro.bottomAnchor.constraint(equalTo: stack.bottomAnchor), pro.trailingAnchor.constraint(equalTo: stack.trailingAnchor), pro.widthAnchor.constraint(equalTo: stack.widthAnchor, multiplier: 0.25)])
        for (i, r) in (face.all?.rows ?? []).enumerated() { stack.addArrangedSubview(line(r, first: i == 0)) }
        take(face)
    }
    func take(_ f: SheetFace) { face = f; if isViewLoaded { dock.draw(f) } }
    private func line(_ r: SheetRow, first: Bool) -> UIView {
        let v = UIView(), name = words(first ? 13 : 15, first ? .semibold : .regular, first ? .footnote : .subheadline, first ? .mSoft : .mInk), heads = (face.all?.rows.first?.items ?? []).map { $0.t }
        name.text = first ? "" : r.t; name.translatesAutoresizingMaskIntoConstraints = false; v.addSubview(name)
        var all: [NSLayoutConstraint] = [name.leadingAnchor.constraint(equalTo: v.leadingAnchor), name.topAnchor.constraint(greaterThanOrEqualTo: v.topAnchor, constant: 8), name.centerYAnchor.constraint(equalTo: v.centerYAnchor), v.heightAnchor.constraint(greaterThanOrEqualToConstant: first ? 36 : 44)]
        var said: [String] = [], after: NSLayoutXAxisAnchor = v.trailingAnchor
        for (n, i) in r.items.enumerated().reversed() {
            let box = UIView(), part: UIView
            if i.k.isEmpty { let l = words(13, n == 1 || first ? .semibold : .regular, .footnote, n == 1 && !first ? .mInk : .mSoft); l.text = i.t; l.textAlignment = .center; part = l } else {
                let p = UIImageView(image: UIImage(systemName: i.k == "Yes" ? "checkmark" : "minus", withConfiguration: UIImage.SymbolConfiguration(textStyle: .subheadline).applying(UIImage.SymbolConfiguration(weight: .semibold))))
                p.tintColor = n == 1 ? .mInk : .mSoft; p.contentMode = .center; part = p
            }
            for x in [box, part] { x.translatesAutoresizingMaskIntoConstraints = false }
            box.addSubview(part); v.addSubview(box)
            all += [box.topAnchor.constraint(equalTo: v.topAnchor), box.bottomAnchor.constraint(equalTo: v.bottomAnchor), box.trailingAnchor.constraint(equalTo: after), box.widthAnchor.constraint(equalTo: v.widthAnchor, multiplier: n == 1 ? 0.25 : 0.2),
                    part.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: 2), part.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -2), part.centerYAnchor.constraint(equalTo: box.centerYAnchor), part.topAnchor.constraint(greaterThanOrEqualTo: box.topAnchor, constant: 6)]
            after = box.leadingAnchor
            if heads.indices.contains(n) { said.insert(heads[n] + ": " + (i.k.isEmpty ? i.t : i.k.lowercased()), at: 0) }
        }
        all.append(name.trailingAnchor.constraint(equalTo: after, constant: -6))
        if !first {
            let cut = UIView()
            cut.backgroundColor = UIColor.mSoft.withAlphaComponent(0.25); cut.translatesAutoresizingMaskIntoConstraints = false; v.addSubview(cut)
            all += [cut.topAnchor.constraint(equalTo: v.topAnchor), cut.leadingAnchor.constraint(equalTo: v.leadingAnchor), cut.trailingAnchor.constraint(equalTo: v.trailingAnchor, constant: 0), cut.heightAnchor.constraint(equalToConstant: 0.5)]
            v.isAccessibilityElement = true; v.accessibilityLabel = ([r.t] + said).joined(separator: ", ")
        }
        NSLayoutConstraint.activate(all)
        return v
    }
}

extension UIColor {   // the page's own tokens
    static let mMark = mile((217, 210, 198), (74, 75, 84))    // --mark, a little lighter in dark as the sheet is too
    static let mCrit = mile((215, 0, 21), (255, 69, 58)), mCritT = mile((184, 0, 18), (255, 69, 58))
    static let mWarn = mile((168, 124, 0), (255, 214, 10)), mWarnT = mile((127, 94, 0), (255, 214, 10))
    static let mGood = mile((30, 158, 71), (48, 209, 88)), mGoodT = mile((22, 122, 55), (48, 209, 88))
}
