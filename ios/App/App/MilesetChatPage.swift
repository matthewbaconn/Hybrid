import UIKit

// The coach, in Apple's own slide-up (Boss, Jan 1, 2027). Same look and order as the page's: the logo on its red glow, the messages, the
// questions to tap, and the box at the bottom. The page keeps the talk and does everything; this draws it (shChat in index.html).
final class ChatPage: UIViewController, UITableViewDelegate, UITextViewDelegate, UIAdaptivePresentationControllerDelegate, FacePage {
    private var face: SheetFace
    private var rows: [String: SheetRow] = [:]
    private var data: UITableViewDiffableDataSource<Int, String>!
    private let table = UITableView(frame: .zero, style: .plain), glow = GlowView(), logo = UIImageView(), disc = UIView(), name = UILabel(), what = UILabel()
    private let talk = UIView(), fade = CAGradientLayer()   // the messages fade out under the header and above the box
    private let box = UITextView(), hint = UILabel(), send = UIButton(type: .system), pill = UIView(), err = UILabel()
    private var boxHigh: NSLayoutConstraint!
    var sent = 0
    var tell: ((String, String?) -> Void)?
    var gone: (() -> Void)?

    init(face: SheetFace) { self.face = face; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .mPage
        for v in [glow, talk, disc, name, what, err, pill] { v.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(v) }
        table.translatesAutoresizingMaskIntoConstraints = false; talk.addSubview(table)
        fade.colors = [UIColor.clear, .clear, .black, .black, .clear].map { $0.cgColor }; talk.layer.mask = fade
        let close = UIButton(type: .close, primaryAction: UIAction { [weak self] _ in guard let self = self, let k = self.face.left?.k else { return }; self.view.endEditing(true); self.tell?(k, nil) })
        close.translatesAutoresizingMaskIntoConstraints = false
        close.accessibilityLabel = "Close"
        view.addSubview(close)
        disc.backgroundColor = .mRed; disc.layer.cornerRadius = 29
        logo.tintColor = .white; logo.contentMode = .scaleAspectFit; logo.translatesAutoresizingMaskIntoConstraints = false
        disc.addSubview(logo)
        name.font = .preferredFont(forTextStyle: .headline); name.textColor = .mInk; name.accessibilityTraits = .header
        what.font = .preferredFont(forTextStyle: .footnote); what.textColor = .mSoft
        err.font = .preferredFont(forTextStyle: .subheadline); err.textColor = .mLink
        for l in [name, what, err] { l.adjustsFontForContentSizeCategory = true; l.numberOfLines = 0; l.textAlignment = .center }
        name.maximumContentSizeCategory = .accessibilityMedium; what.maximumContentSizeCategory = .accessibilityMedium
        table.backgroundColor = .clear; table.separatorStyle = .none; table.keyboardDismissMode = .interactive; table.delegate = self; table.allowsSelection = false
        table.contentInset = UIEdgeInsets(top: 36, left: 0, bottom: 20, right: 0)
        table.register(ChatCell.self, forCellReuseIdentifier: "c")
        data = UITableViewDiffableDataSource(tableView: table) { [weak self] t, at, id in
            let c = t.dequeueReusableCell(withIdentifier: "c", for: at)
            if let self = self, let x = self.rows[id] { (c as? ChatCell)?.draw(x) { [weak self] k in self?.tell?(k, nil) } }
            return c
        }
        data.defaultRowAnimation = .fade
        pill.backgroundColor = .mCard; pill.layer.cornerRadius = 24; pill.layer.cornerCurve = .continuous
        box.font = .preferredFont(forTextStyle: .body); box.adjustsFontForContentSizeCategory = true; box.textColor = .mInk; box.tintColor = .mLink; box.backgroundColor = .clear
        box.textContainerInset = UIEdgeInsets(top: 11, left: 0, bottom: 11, right: 0); box.textContainer.lineFragmentPadding = 0; box.delegate = self; box.returnKeyType = .send
        hint.font = box.font; hint.adjustsFontForContentSizeCategory = true; hint.textColor = UIColor.mSoft.withAlphaComponent(0.8); hint.isAccessibilityElement = false; hint.adjustsFontSizeToFitWidth = true; hint.minimumScaleFactor = 0.5
        var c = UIButton.Configuration.filled()
        c.image = UIImage(systemName: "arrow.up", withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .bold)); c.cornerStyle = .capsule; c.baseBackgroundColor = .mRed; c.baseForegroundColor = .white
        send.configuration = c; send.accessibilityLabel = "Send"
        send.addAction(UIAction { [weak self] _ in self?.go() }, for: .touchUpInside)
        for v in [box, hint, send] { v.translatesAutoresizingMaskIntoConstraints = false; pill.addSubview(v) }
        boxHigh = box.heightAnchor.constraint(equalToConstant: 44)
        let low = pill.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor, constant: -8)
        NSLayoutConstraint.activate([
            glow.topAnchor.constraint(equalTo: view.topAnchor), glow.leadingAnchor.constraint(equalTo: view.leadingAnchor), glow.trailingAnchor.constraint(equalTo: view.trailingAnchor), glow.heightAnchor.constraint(equalToConstant: 330),
            close.topAnchor.constraint(equalTo: view.topAnchor, constant: 18), close.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16), close.widthAnchor.constraint(equalToConstant: 44), close.heightAnchor.constraint(equalToConstant: 44),
            disc.topAnchor.constraint(equalTo: view.topAnchor, constant: 24), disc.centerXAnchor.constraint(equalTo: view.centerXAnchor), disc.widthAnchor.constraint(equalToConstant: 58), disc.heightAnchor.constraint(equalToConstant: 58),
            logo.centerXAnchor.constraint(equalTo: disc.centerXAnchor), logo.centerYAnchor.constraint(equalTo: disc.centerYAnchor), logo.widthAnchor.constraint(equalToConstant: 32), logo.heightAnchor.constraint(equalToConstant: 32),
            name.topAnchor.constraint(equalTo: disc.bottomAnchor, constant: 7), name.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 24), name.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -24),
            what.topAnchor.constraint(equalTo: name.bottomAnchor, constant: 2), what.leadingAnchor.constraint(equalTo: name.leadingAnchor), what.trailingAnchor.constraint(equalTo: name.trailingAnchor),
            talk.topAnchor.constraint(equalTo: what.bottomAnchor), talk.leadingAnchor.constraint(equalTo: view.leadingAnchor), talk.trailingAnchor.constraint(equalTo: view.trailingAnchor), talk.bottomAnchor.constraint(equalTo: err.topAnchor, constant: -4),
            table.topAnchor.constraint(equalTo: talk.topAnchor), table.bottomAnchor.constraint(equalTo: talk.bottomAnchor), table.leadingAnchor.constraint(equalTo: talk.leadingAnchor), table.trailingAnchor.constraint(equalTo: talk.trailingAnchor),
            err.leadingAnchor.constraint(equalTo: name.leadingAnchor), err.trailingAnchor.constraint(equalTo: name.trailingAnchor), err.bottomAnchor.constraint(equalTo: pill.topAnchor, constant: -6),
            pill.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12), pill.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12), low,
            box.topAnchor.constraint(equalTo: pill.topAnchor, constant: 2), box.bottomAnchor.constraint(equalTo: pill.bottomAnchor, constant: -2), box.leadingAnchor.constraint(equalTo: pill.leadingAnchor, constant: 18), box.trailingAnchor.constraint(equalTo: send.leadingAnchor, constant: -8), boxHigh,
            hint.leadingAnchor.constraint(equalTo: box.leadingAnchor), hint.trailingAnchor.constraint(equalTo: box.trailingAnchor), hint.topAnchor.constraint(equalTo: box.topAnchor, constant: 11),
            send.trailingAnchor.constraint(equalTo: pill.trailingAnchor, constant: -4), send.bottomAnchor.constraint(equalTo: pill.bottomAnchor, constant: -4), send.widthAnchor.constraint(equalToConstant: 40), send.heightAnchor.constraint(equalToConstant: 40)
        ])
        take(face)
    }

    func take(_ next: SheetFace) {
        face = next
        guard isViewLoaded, data != nil else { return }
        name.text = next.title; what.text = next.sub
        logo.image = SheetPics.icon(next.logo)
        err.text = next.err
        glow.think(next.busy)
        let list = next.parts.flatMap { $0.rows }, old = rows, first = data.snapshot().numberOfItems == 0
        rows = Dictionary(uniqueKeysWithValues: list.map { ($0.id, $0) })
        var shot = NSDiffableDataSourceSnapshot<Int, String>()
        shot.appendSections([0]); shot.appendItems(list.map { $0.id })
        shot.reconfigureItems(list.filter { old[$0.id] != nil && old[$0.id] != $0 }.map { $0.id })
        let more = list.contains { old[$0.id] == nil } || list.contains { old[$0.id] != nil && old[$0.id] != $0 }
        data.apply(shot, animatingDifferences: !first && view.window != nil && !UIAccessibility.isReduceMotionEnabled) { [weak self] in if more { self?.down(!first, from: first ? nil : list.firstIndex { old[$0.id] == nil && $0.kind != "busy" }) } }
        if let x = next.input {
            if box.text != x.v && box.markedTextRange == nil && !(box.isFirstResponder && next.n < sent) { box.text = x.v }
            hint.text = x.ph; box.accessibilityLabel = x.s.isEmpty ? x.ph : x.s
        }
        if !first, let new = list.last(where: { old[$0.id] == nil && $0.kind == "it" }) { UIAccessibility.post(notification: .announcement, argument: new.t) }
        fitBox()
    }
    private func down(_ move: Bool, from new: Int? = nil) {
        let n = table.numberOfRows(inSection: 0)
        if var i = new, i < n {   // an answer longer than the room there is starts at its first line, with the question over it
            if i > 0, let id = data.itemIdentifier(for: IndexPath(row: i - 1, section: 0)), rows[id]?.kind == "me" { i -= 1 }
            table.layoutIfNeeded()
            if table.rect(forSection: 0).maxY - table.rectForRow(at: IndexPath(row: i, section: 0)).minY > table.bounds.height - 56 { table.scrollToRow(at: IndexPath(row: i, section: 0), at: .top, animated: move && !UIAccessibility.isReduceMotionEnabled); return }
        }
        if n > 0 { table.scrollToRow(at: IndexPath(row: n - 1, section: 0), at: .bottom, animated: move && !UIAccessibility.isReduceMotionEnabled) }
    }
    private func fitBox() {
        hint.isHidden = !box.text.isEmpty
        send.isEnabled = !face.busy && box.text.trimmingCharacters(in: .whitespacesAndNewlines).count > 1
        guard box.bounds.width > 0 else { return }
        let h = min(max(44, ceil(box.sizeThatFits(CGSize(width: box.bounds.width, height: .greatestFiniteMagnitude)).height)), 132)
        if abs(h - boxHigh.constant) > 1 { boxHigh.constant = h }
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        CATransaction.begin(); CATransaction.setDisableActions(true)
        let h = max(80, talk.bounds.height)
        fade.frame = talk.bounds; fade.locations = [0, 6 / h, 34 / h, 1 - 18 / h, 1].map { NSNumber(value: Double($0)) }
        CATransaction.commit()
        fitBox()
    }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); down(false); UIAccessibility.post(notification: .screenChanged, argument: name) }
    func textViewDidChange(_ t: UITextView) { fitBox(); if let k = face.input?.k { tell?(k, t.text) } }
    func textViewDidBeginEditing(_ t: UITextView) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in self?.down(true) } }
    func textView(_ t: UITextView, shouldChangeTextIn range: NSRange, replacementText s: String) -> Bool {
        if s == "\n" { go(); return false }
        return (t.text as NSString).length - range.length + (s as NSString).length <= 600   // as the page's box
    }
    private func go() { if send.isEnabled, let k = face.right?.k { tell?(k, nil) } }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { gone?() }
    func presentationControllerWillDismiss(_ presentationController: UIPresentationController) { onLeaving(presentationController) { [weak self] in self?.gone?() } }
}

final class GlowView: UIView {
    override class var layerClass: AnyClass { CAGradientLayer.self }
    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        let g = layer as? CAGradientLayer
        g?.type = .radial; g?.startPoint = CGPoint(x: 0.5, y: 0); g?.endPoint = CGPoint(x: 1.32, y: 0.8); g?.locations = [0, 0.5, 0.8]
        tone()
    }
    required init?(coder: NSCoder) { nil }
    override func traitCollectionDidChange(_ was: UITraitCollection?) { super.traitCollectionDidChange(was); tone() }
    private func tone() {
        let dark = traitCollection.userInterfaceStyle == .dark, c = UIColor.mRed.resolvedColor(with: traitCollection)
        (layer as? CAGradientLayer)?.colors = [c.withAlphaComponent(dark ? 0.66 : 0.27).cgColor, c.withAlphaComponent(dark ? 0.22 : 0.09).cgColor, c.withAlphaComponent(0).cgColor]
    }
    func think(_ on: Bool) {
        if !on || UIAccessibility.isReduceMotionEnabled { layer.removeAnimation(forKey: "think"); return }
        if layer.animation(forKey: "think") != nil { return }
        let a = CABasicAnimation(keyPath: "opacity")
        a.fromValue = 1; a.toValue = 0.45; a.duration = 1.5; a.autoreverses = true; a.repeatCount = .infinity; a.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
        layer.add(a, forKey: "think")
    }
}

final class BubbleView: UIView {
    var fill: UIColor = .clear, tail: UIRectCorner = []
    override init(frame: CGRect) { super.init(frame: frame); isOpaque = false; contentMode = .redraw }
    required init?(coder: NSCoder) { nil }
    override func draw(_ r: CGRect) {   // round, with the corner by its speaker almost square, as on the page
        fill.setFill()
        let big: CGFloat = min(20, bounds.height / 2)
        UIBezierPath(roundedRect: bounds, byRoundingCorners: UIRectCorner.allCorners.subtracting(tail), cornerRadii: CGSize(width: big, height: big)).fill()
    }
}

// one thing in the talk: me, it, mid (small, centered), note (small), chip (a question to tap), card (a change to confirm), btn, done, meta, busy
final class ChatCell: UITableViewCell {
    private let stack = UIStackView()
    private var lead: NSLayoutConstraint!, trail: NSLayoutConstraint!, width: NSLayoutConstraint!, top: NSLayoutConstraint!
    override init(style: UITableViewCell.CellStyle, reuseIdentifier: String?) {
        super.init(style: style, reuseIdentifier: reuseIdentifier)
        backgroundColor = .clear; selectionStyle = .none
        stack.axis = .vertical; stack.spacing = 4; stack.translatesAutoresizingMaskIntoConstraints = false
        contentView.addSubview(stack)
        lead = stack.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 16); trail = stack.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -16)
        width = stack.widthAnchor.constraint(lessThanOrEqualTo: contentView.widthAnchor, multiplier: 0.86)
        top = stack.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 3)
        let low = stack.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -3)
        low.priority = .init(999)
        NSLayoutConstraint.activate([top, low])
    }
    required init?(coder: NSCoder) { nil }

    private func label(_ text: String, _ style: UIFont.TextStyle, _ color: UIColor) -> UILabel {
        let l = UILabel()
        l.text = text; l.font = .preferredFont(forTextStyle: style); l.adjustsFontForContentSizeCategory = true; l.textColor = color; l.numberOfLines = 0
        return l
    }
    private func wrap(_ v: UIView, _ fill: UIColor, _ tail: UIRectCorner, _ x: CGFloat = 15, _ y: CGFloat = 10) -> UIView {
        let b = BubbleView()
        b.fill = fill; b.tail = tail
        v.translatesAutoresizingMaskIntoConstraints = false
        b.addSubview(v)
        NSLayoutConstraint.activate([v.topAnchor.constraint(equalTo: b.topAnchor, constant: y), v.bottomAnchor.constraint(equalTo: b.bottomAnchor, constant: -y), v.leadingAnchor.constraint(equalTo: b.leadingAnchor, constant: x), v.trailingAnchor.constraint(equalTo: b.trailingAnchor, constant: -x)])
        return b
    }
    private func button(_ i: SheetItem, _ c: UIButton.Configuration, _ tap: @escaping (String) -> Void) -> UIButton {
        var c = c
        c.title = i.t; c.titleLineBreakMode = .byWordWrapping
        let b = UIButton(configuration: c, primaryAction: UIAction { _ in tap(i.k) })
        b.isEnabled = !i.off; b.titleLabel?.numberOfLines = 0; b.heightAnchor.constraint(greaterThanOrEqualToConstant: 44).isActive = true
        return b
    }
    private func small(_ i: SheetItem, _ tap: @escaping (String) -> Void) -> UIButton {
        var c = UIButton.Configuration.plain()
        c.baseForegroundColor = .mInk; c.contentInsets = .init(top: 6, leading: 0, bottom: 6, trailing: 12)
        c.titleTextAttributesTransformer = .init { a in var a = a; a.font = UIFont.preferredFont(forTextStyle: .footnote); return a }
        return button(i, c, tap)
    }
    private func side(_ right: Bool?, full: Bool = false) {   // true: at the right, false: at the left, nil: across
        NSLayoutConstraint.deactivate([lead, trail, width])
        NSLayoutConstraint.activate(right == nil || full ? [lead, trail] : right == true ? [trail, width] : [lead, width])
    }

    func draw(_ x: SheetRow, tap: @escaping (String) -> Void) {
        for v in stack.arrangedSubviews { v.removeFromSuperview() }
        stack.alignment = .fill; top.constant = 3
        let it = UIColor.mile((255, 255, 255), (36, 37, 43))
        switch x.kind {
        case "me": side(true); top.constant = 6; stack.addArrangedSubview(wrap(label(x.t, .body, .white), .mRed, .bottomRight))
        case "it": side(false); top.constant = 6; stack.addArrangedSubview(wrap(label(x.t, .body, .mInk), it, .bottomLeft))
        case "busy":
            side(false); top.constant = 6
            let d = DotsView()
            stack.addArrangedSubview(wrap(d, it, .bottomLeft, 17, 17))
            isAccessibilityElement = true; accessibilityLabel = x.t
            return
        case "mid": side(nil); let l = label(x.t, .footnote, .mSoft); l.textAlignment = .center; stack.addArrangedSubview(l)
        case "chip":
            side(true)
            var c = UIButton.Configuration.plain()
            c.baseForegroundColor = .mLink; c.cornerStyle = .fixed; c.background.cornerRadius = 22; c.background.strokeColor = .mLink; c.background.strokeWidth = 1.5
            c.contentInsets = .init(top: 9, leading: 16, bottom: 9, trailing: 16)
            stack.addArrangedSubview(button(SheetItem(x.k, x.t), c, tap))
        case "card":
            side(false, full: true); top.constant = 6
            let s = UIStackView()
            s.axis = .vertical; s.spacing = 8
            s.addArrangedSubview(label(x.t, .headline, .mInk))
            for r in x.lines {
                let line = UIStackView(), what = label(r.t, .body, .mInk)
                line.spacing = 10; line.alignment = .firstBaseline
                if r.k.hasPrefix("data:") { let p = UIImageView(image: SheetPics.icon(r.k)); p.tintColor = .mSoft; p.contentMode = .scaleAspectFit; p.widthAnchor.constraint(equalToConstant: 24).isActive = true; p.heightAnchor.constraint(equalToConstant: 24).isActive = true; line.alignment = .center; line.addArrangedSubview(p) }
                else if !r.k.isEmpty { let d = label(r.k, .subheadline, .mSoft); d.setContentHuggingPriority(.required, for: .horizontal); d.setContentCompressionResistancePriority(.required, for: .horizontal); d.widthAnchor.constraint(greaterThanOrEqualToConstant: 38).isActive = true; line.addArrangedSubview(d) }
                line.addArrangedSubview(what); s.addArrangedSubview(line)
            }
            if !x.s.isEmpty { s.addArrangedSubview(label(x.s, .subheadline, .mSoft)) }
            let b = UIStackView()
            b.spacing = 10; b.distribution = .fillEqually
            for i in x.items {
                var c = i.on ? UIButton.Configuration.filled() : .gray()
                c.cornerStyle = .capsule; c.baseForegroundColor = i.on ? .white : .mInk
                if i.on { c.baseBackgroundColor = .mRed }
                b.addArrangedSubview(button(i, c, tap))
            }
            s.addArrangedSubview(b); stack.addArrangedSubview(wrap(s, it, [], 16, 14))
        case "btn":
            side(false)
            var c = UIButton.Configuration.filled()
            c.baseBackgroundColor = it; c.baseForegroundColor = .mInk; c.cornerStyle = .large; c.contentInsets = .init(top: 12, leading: 16, bottom: 12, trailing: 16)
            stack.addArrangedSubview(button(SheetItem(x.k, x.t, off: x.off), c, tap))
        case "meta", "done":
            side(false, full: true); stack.alignment = .leading; stack.spacing = 0
            stack.addArrangedSubview(label(x.t, x.kind == "done" ? .subheadline : .footnote, x.kind == "done" ? .mInk : .mSoft))
            let b = UIStackView(arrangedSubviews: x.items.map { small($0, tap) })
            b.spacing = 10; stack.addArrangedSubview(b)
        default: side(false); stack.addArrangedSubview(label(x.t, .footnote, .mSoft))
        }
        isAccessibilityElement = false; accessibilityLabel = nil
    }
}

final class DotsView: UIView {
    private var dots: [CALayer] = []
    override init(frame: CGRect) {
        super.init(frame: frame)
        for i in 0..<3 { let d = CALayer(); d.frame = CGRect(x: i * 14, y: 0, width: 8, height: 8); d.cornerRadius = 4; layer.addSublayer(d); dots.append(d) }
        widthAnchor.constraint(equalToConstant: 36).isActive = true; heightAnchor.constraint(equalToConstant: 8).isActive = true
    }
    required init?(coder: NSCoder) { nil }
    override func didMoveToWindow() {
        super.didMoveToWindow()
        for (i, d) in dots.enumerated() {
            d.backgroundColor = UIColor.mSoft.resolvedColor(with: traitCollection).cgColor
            guard window != nil, !UIAccessibility.isReduceMotionEnabled, d.animation(forKey: "b") == nil else { continue }
            let a = CAKeyframeAnimation(keyPath: "opacity")
            a.values = [0.3, 1, 0.3]; a.duration = 1.1; a.repeatCount = .infinity; a.timeOffset = 1.1 - Double(i) * 0.15
            d.add(a, forKey: "b")
        }
    }
}
