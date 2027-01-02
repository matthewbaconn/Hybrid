import UIKit

// The + in Apple's own slide-up (Boss, Jan 1, 2027): the big next step, the six shortcuts (hold one to move it) and the two buttons under
// them, in the page's order. The page says what is on it and does what is tapped (nxApple in index.html).
final class MenuPage: UIViewController, UICollectionViewDelegate, UIAdaptivePresentationControllerDelegate, FacePage {
    private var face: SheetFace
    private var rows: [String: SheetRow] = [:]
    private var list: UICollectionView!
    private var data: UICollectionViewDiffableDataSource<Int, String>!
    private var fit: CGFloat = 400
    var sent = 0
    var tell: ((String, String?) -> Void)?
    var gone: (() -> Void)?

    init(face: SheetFace) { self.face = face; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .mPage
        list = UICollectionView(frame: view.bounds, collectionViewLayout: layout())
        list.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        list.backgroundColor = .clear; list.delegate = self; list.alwaysBounceVertical = false
        list.contentInset = UIEdgeInsets(top: 26, left: 0, bottom: 8, right: 0)
        view.addSubview(list)
        let cell = UICollectionView.CellRegistration<TileCell, String> { [weak self] c, at, id in
            guard let self = self, let x = self.rows[id] else { return }
            c.draw(x, at.section)
            c.accessibilityCustomActions = at.section != 1 ? nil : [("Move earlier", -1), ("Move later", 1)].map { name, by in UIAccessibilityCustomAction(name: name) { [weak self] _ in self?.step(id, by) ?? false } }
        }
        let foot = UICollectionView.SupplementaryRegistration<UICollectionViewListCell>(elementKind: UICollectionView.elementKindSectionFooter) { [weak self] v, _, _ in
            var c = UIListContentConfiguration.groupedFooter()
            c.text = self?.face.sub; c.textProperties.alignment = .center; c.textProperties.color = .mSoft
            v.contentConfiguration = c; v.backgroundConfiguration = .clear()
        }
        data = UICollectionViewDiffableDataSource(collectionView: list) { v, at, id in v.dequeueConfiguredReusableCell(using: cell, for: at, item: id) }
        data.supplementaryViewProvider = { v, _, at in v.dequeueConfiguredReusableSupplementary(using: foot, for: at) }
        data.reorderingHandlers.canReorderItem = { [weak self] id in self?.data.indexPath(for: id)?.section == 1 }
        data.reorderingHandlers.didReorder = { [weak self] _ in self?.told() }
        let hold = UILongPressGestureRecognizer(target: self, action: #selector(held))
        hold.minimumPressDuration = 0.42
        list.addGestureRecognizer(hold)
        take(face)
    }
    private func layout() -> UICollectionViewLayout {
        UICollectionViewCompositionalLayout { [weak self] n, env in
            let big = env.traitCollection.preferredContentSizeCategory.isAccessibilityCategory, cols = n == 0 ? 1 : n == 1 ? (big ? 2 : 3) : (big ? 1 : 2), high = NSCollectionLayoutDimension.estimated(n == 0 ? 76 : n == 1 ? 84 : 50)
            let item = NSCollectionLayoutItem(layoutSize: .init(widthDimension: .fractionalWidth(1), heightDimension: high))
            let line = NSCollectionLayoutGroup.horizontal(layoutSize: .init(widthDimension: .fractionalWidth(1), heightDimension: high), subitem: item, count: cols)
            line.interItemSpacing = .fixed(8)
            let s = NSCollectionLayoutSection(group: line)
            s.interGroupSpacing = 8
            s.contentInsets = .init(top: 0, leading: 16, bottom: n == 2 ? 0 : 10, trailing: 16)
            if n == 2, self?.face.sub.isEmpty == false { s.boundarySupplementaryItems = [.init(layoutSize: .init(widthDimension: .fractionalWidth(1), heightDimension: .estimated(32)), elementKind: UICollectionView.elementKindSectionFooter, alignment: .bottom)] }
            return s
        }
    }
    func take(_ next: SheetFace) {
        face = next
        guard isViewLoaded, data != nil else { return }
        rows = Dictionary(uniqueKeysWithValues: next.parts.flatMap { $0.rows }.map { ($0.id, $0) })
        var shot = NSDiffableDataSourceSnapshot<Int, String>()
        for (n, p) in next.parts.enumerated() { shot.appendSections([n]); shot.appendItems(p.rows.map { $0.id }, toSection: n) }
        data.apply(shot, animatingDifferences: false)
    }
    private func told() { tell?("order", data.snapshot().itemIdentifiers(inSection: 1).compactMap { rows[$0]?.k }.joined(separator: ",")) }
    private func step(_ id: String, _ by: Int) -> Bool {
        var s = data.snapshot()
        let all = s.itemIdentifiers(inSection: 1)
        guard let i = all.firstIndex(of: id), all.indices.contains(i + by) else { return false }
        if by < 0 { s.moveItem(id, beforeItem: all[i + by]) } else { s.moveItem(id, afterItem: all[i + by]) }
        data.apply(s, animatingDifferences: false)
        told()
        return true
    }

    private let feel = UISelectionFeedbackGenerator()
    private var over: IndexPath?
    @objc private func held(_ g: UILongPressGestureRecognizer) {
        let p = g.location(in: list)
        switch g.state {
        case .began:
            guard let at = list.indexPathForItem(at: p), at.section == 1 else { return }
            over = at; UIImpactFeedbackGenerator(style: .medium).impactOccurred(); feel.prepare()
            list.beginInteractiveMovementForItem(at: at)
        case .changed: list.updateInteractiveMovementTargetPosition(p)
        case .ended: list.endInteractiveMovement()
        default: list.cancelInteractiveMovement()
        }
    }
    func collectionView(_ v: UICollectionView, targetIndexPathForMoveOfItemFromOriginalIndexPath from: IndexPath, atCurrentIndexPath now: IndexPath, toProposedIndexPath to: IndexPath) -> IndexPath {
        guard to.section == 1 else { return now }
        if over != to { over = to; feel.selectionChanged() }
        return to
    }
    func collectionView(_ v: UICollectionView, didSelectItemAt at: IndexPath) {
        v.deselectItem(at: at, animated: true)
        if let id = data.itemIdentifier(for: at), let x = rows[id] { tell?(x.k, nil) }
    }

    func fitSheet(_ nav: UINavigationController) {
        guard let sheet = nav.sheetPresentationController else { return }
        if #available(iOS 16.0, *) { sheet.detents = [.custom(identifier: .init("fit")) { [weak self] room in min(self?.fit ?? room.maximumDetentValue, room.maximumDetentValue) }] } else { sheet.detents = [.medium(), .large()] }
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let h = ceil(list.collectionViewLayout.collectionViewContentSize.height + list.contentInset.top + list.contentInset.bottom)
        guard h > 60, abs(h - fit) > 1 else { return }
        fit = h
        if #available(iOS 16.0, *), let sheet = navigationController?.sheetPresentationController {
            if view.window == nil { sheet.invalidateDetents() } else { sheet.animateChanges { sheet.invalidateDetents() } }
        }
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { gone?() }
    func presentationControllerWillDismiss(_ presentationController: UIPresentationController) { onLeaving(presentationController) { [weak self] in self?.gone?() } }
}

final class TileCell: UICollectionViewCell {
    private let pic = UIImageView(), round = UIView(), name = UILabel(), more = UILabel(), arrow = UIImageView(image: UIImage(systemName: "chevron.right", withConfiguration: UIImage.SymbolConfiguration(textStyle: .footnote, scale: .medium))), words = UIStackView(), line = UIStackView()
    private var at = 0
    override init(frame: CGRect) {
        super.init(frame: frame)
        pic.contentMode = .scaleAspectFit; pic.translatesAutoresizingMaskIntoConstraints = false
        round.addSubview(pic); round.layer.cornerRadius = 21
        for l in [name, more] { l.adjustsFontForContentSizeCategory = true; l.numberOfLines = 0; words.addArrangedSubview(l) }
        words.axis = .vertical; words.spacing = 3
        for v in [round, words, arrow] { line.addArrangedSubview(v) }
        line.alignment = .center; line.translatesAutoresizingMaskIntoConstraints = false
        arrow.tintColor = .white; arrow.setContentHuggingPriority(.required, for: .horizontal); arrow.setContentCompressionResistancePriority(.required, for: .horizontal)
        contentView.addSubview(line)
        let low = line.bottomAnchor.constraint(equalTo: contentView.bottomAnchor, constant: -12)
        low.priority = .init(999)
        NSLayoutConstraint.activate([line.topAnchor.constraint(equalTo: contentView.topAnchor, constant: 12), low, line.leadingAnchor.constraint(equalTo: contentView.leadingAnchor, constant: 12), line.trailingAnchor.constraint(equalTo: contentView.trailingAnchor, constant: -12),
                                     pic.centerXAnchor.constraint(equalTo: round.centerXAnchor), pic.centerYAnchor.constraint(equalTo: round.centerYAnchor), side, disc, disc2, tall])
        isAccessibilityElement = true; accessibilityTraits = .button
    }
    required init?(coder: NSCoder) { nil }
    private lazy var side = pic.widthAnchor.constraint(equalToConstant: 23)
    private lazy var disc = round.widthAnchor.constraint(equalToConstant: 42)
    private lazy var disc2 = round.heightAnchor.constraint(equalToConstant: 42)
    private lazy var tall: NSLayoutConstraint = { let c = contentView.heightAnchor.constraint(greaterThanOrEqualToConstant: 76); c.priority = .init(998); return c }()

    func draw(_ x: SheetRow, _ section: Int) {
        at = section
        let big = section == 0, tile = section == 1, size: CGFloat = big ? 23 : tile ? 26 : 19, room: CGFloat = big ? 42 : size
        pic.image = SheetPics.icon(x.icon); pic.tintColor = big ? .white : tile ? .mLink : .mSoft
        side.constant = size; disc.constant = room; disc2.constant = room; tall.constant = big ? 76 : tile ? 84 : 50
        round.backgroundColor = big ? UIColor.white.withAlphaComponent(0.18) : .clear
        name.text = x.t; more.text = x.s; more.isHidden = x.s.isEmpty; arrow.isHidden = !big
        name.font = big ? UIFontMetrics(forTextStyle: .title3).scaledFont(for: .systemFont(ofSize: 20, weight: .bold)) : UIFontMetrics(forTextStyle: .subheadline).scaledFont(for: .systemFont(ofSize: 15, weight: .semibold))
        more.font = .preferredFont(forTextStyle: .footnote)
        name.textColor = big ? .white : .mInk; more.textColor = .white
        line.axis = tile ? .vertical : .horizontal; line.spacing = tile ? 8 : big ? 13 : 8
        line.distribution = .fill
        name.textAlignment = tile ? .center : .natural
        name.numberOfLines = tile ? 1 : 0; name.adjustsFontSizeToFitWidth = tile; name.minimumScaleFactor = tile ? 0.5 : 1   // "Describe" stays one word at the largest text
        words.setContentHuggingPriority(big ? .defaultLow : .required, for: .horizontal)
        contentView.layoutMargins = .zero
        accessibilityLabel = big ? [x.t, x.s].filter { !$0.isEmpty }.joined(separator: ", ") : x.v.isEmpty ? x.t : x.v
        setNeedsUpdateConfiguration()
    }
    override func updateConfiguration(using state: UICellConfigurationState) {
        var b = UIBackgroundConfiguration.clear()
        b.cornerRadius = 16
        let down = state.isHighlighted || state.isSelected
        b.backgroundColor = at == 0 ? .mRed : down ? .mDown : .mCard
        if state.cellDragState != .none { b.strokeColor = .mLink; b.strokeWidth = 2 }
        backgroundConfiguration = b
        alpha = at == 0 && down ? 0.85 : 1
    }
}
