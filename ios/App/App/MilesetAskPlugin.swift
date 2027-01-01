import Capacitor
import UIKit

// Apple's own "Are you sure?" boxes and short pick lists (Boss, Jan 1, 2027: "the slide up and the pop ups are Apple native ones").
// The page builds its box as always and keeps it, unseen; this shows the same words as an Apple alert, or as a list on an Apple sheet, and
// answers once, when it closes: {i: n} for the button picked, {} when it was closed without one. The page then presses its own button
// (ownTop in index.html, tests/own_pops.mjs), so what each one does lives in one place. If this can't show, the page shows its own.
@objc(MilesetAskPlugin)
public class MilesetAskPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetAskPlugin"
    public let jsName = "MilesetAsk"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sure", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)
    ]
    private weak var open: UIViewController?
    private var answer: ((Int?) -> Void)?

    // {title, text, yes, no, red}
    @objc func sure(_ call: CAPPluginCall) {
        guard let title = call.getString("title"), let yes = call.getString("yes") else { call.reject("nothing to ask"); return }
        let text = call.getString("text"), no = call.getString("no") ?? "Cancel", red = call.getBool("red") ?? false
        DispatchQueue.main.async {
            let box = UIAlertController(title: title, message: text, preferredStyle: .alert)
            box.view.tintColor = .label
            box.addAction(UIAlertAction(title: no, style: .cancel) { [weak self] _ in self?.done(nil) })
            box.addAction(UIAlertAction(title: yes, style: red ? .destructive : .default) { [weak self] _ in self?.done(0) })
            self.show(box, call)
        }
    }

    // {title, text, rows: [{title, text, off, act}], note}: `act` is a button under the list rather than a row in it
    @objc func pick(_ call: CAPPluginCall) {
        let rows: [PickRow] = (call.getArray("rows") ?? []).enumerated().compactMap { n, item in
            guard let o = item as? JSObject, let title = o["title"] as? String else { return nil }
            return PickRow(n: n, title: title, text: o["text"] as? String ?? "", off: o["off"] as? Bool ?? false, act: o["act"] as? Bool ?? false)
        }
        guard let title = call.getString("title"), !rows.isEmpty, rows.count == (call.getArray("rows") ?? []).count else { call.reject("nothing to pick"); return }
        let text = call.getString("text") ?? "", note = call.getString("note") ?? ""
        DispatchQueue.main.async {
            let list = PickList(rows: rows, top: text, note: note) { [weak self] n in self?.done(n) }
            list.title = title
            let nav = UINavigationController(rootViewController: list)
            nav.modalPresentationStyle = .pageSheet
            nav.presentationController?.delegate = list
            if let sheet = nav.sheetPresentationController {
                sheet.prefersGrabberVisible = true
                if #available(iOS 16.0, *) {
                    sheet.detents = [.custom(identifier: .init("fit")) { [weak list] room in min(list?.fit ?? room.maximumDetentValue, room.maximumDetentValue) }]
                } else {
                    sheet.detents = [.medium(), .large()]
                }
            }
            self.show(nav, call)
        }
    }

    // The page closed its own one (another screen opened, a notification was tapped)
    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.done(nil); call.resolve() }
    }

    private func show(_ next: UIViewController, _ call: CAPPluginCall, tries: Int = 0) {
        guard let page = bridge?.viewController, page.view.window != nil else { call.reject("can't show"); return }
        if let up = page.presentedViewController {   // the one before is still sliding away: wait for it, but never cover something else of Apple's
            guard up.isBeingDismissed, tries < 30 else { call.reject("can't show"); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.04) { self.show(next, call, tries: tries + 1) }
            return
        }
        page.view.endEditing(true)
        next.overrideUserInterfaceStyle = page.traitCollection.userInterfaceStyle
        open = next
        answer = { n in call.resolve(n.map { ["i": $0] } ?? [:]) }
        page.present(next, animated: true)
    }

    private func done(_ n: Int?) {
        guard let tell = answer else { return }
        answer = nil
        if let up = open, up.presentingViewController != nil, !up.isBeingDismissed { up.dismiss(animated: true) }
        open = nil
        tell(n)
    }
}

struct PickRow { let n: Int, title: String, text: String, off: Bool, act: Bool }

private extension UIColor {
    static func look(_ light: (CGFloat, CGFloat, CGFloat), _ dark: (CGFloat, CGFloat, CGFloat)) -> UIColor {
        UIColor { t in
            let c = t.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: c.0 / 255, green: c.1 / 255, blue: c.2 / 255, alpha: 1)
        }
    }
    static let pickPage = look((246, 242, 235), (20, 21, 26))    // --bg, and --surface in dark
    static let pickCard = look((255, 255, 255), (32, 33, 39))    // --surface, and --sunk in dark
    static let pickDown = look((239, 234, 226), (45, 46, 54))    // a row under the finger
    static let pickInk = look((9, 10, 13), (246, 242, 235))      // --ink
    static let pickSoft = look((94, 89, 82), (185, 179, 170))    // --muted
    static let pickLink = look((168, 31, 35), (240, 78, 83))     // --accent-2
}

// An ordinary iOS list: Apple's table, rows, arrows, title bar and close button, in Mileset's colors
final class PickList: UITableViewController, UIAdaptivePresentationControllerDelegate {
    private let parts: [[PickRow]], top: String, note: String
    private var pick: ((Int?) -> Void)?
    private(set) var fit: CGFloat = 320

    init(rows: [PickRow], top: String, note: String, pick: @escaping (Int?) -> Void) {
        parts = [rows.filter { !$0.act }, rows.filter { $0.act }].filter { !$0.isEmpty }
        self.top = top
        self.note = note
        self.pick = pick
        super.init(style: .insetGrouped)
    }
    required init?(coder: NSCoder) { nil }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "row")
        tableView.backgroundColor = .pickPage
        tableView.alwaysBounceVertical = false
        navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.end(nil) })
        navigationItem.rightBarButtonItem?.tintColor = .pickInk
        let bar = UINavigationBarAppearance()
        bar.configureWithDefaultBackground()
        bar.backgroundColor = .pickPage
        bar.shadowColor = .clear
        bar.titleTextAttributes = [.foregroundColor: UIColor.pickInk]
        navigationItem.standardAppearance = bar
        navigationItem.scrollEdgeAppearance = bar
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        let h = ceil(tableView.contentSize.height + view.safeAreaInsets.top)
        guard abs(h - fit) > 1 else { return }
        fit = h
        if #available(iOS 16.0, *) { navigationController?.sheetPresentationController?.invalidateDetents() }
    }

    private func end(_ n: Int?) {
        let tell = pick
        pick = nil
        tell?(n)
    }
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) { end(nil) }

    override func numberOfSections(in tableView: UITableView) -> Int { parts.count }
    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { parts[section].count }
    override func tableView(_ tableView: UITableView, viewForHeaderInSection section: Int) -> UIView? { section == 0 ? words(top) : nil }
    override func tableView(_ tableView: UITableView, viewForFooterInSection section: Int) -> UIView? { section == 0 ? words(note) : nil }
    override func tableView(_ tableView: UITableView, heightForHeaderInSection section: Int) -> CGFloat { section == 0 && !top.isEmpty ? UITableView.automaticDimension : 8 }
    override func tableView(_ tableView: UITableView, heightForFooterInSection section: Int) -> CGFloat { section == 0 && !note.isEmpty ? UITableView.automaticDimension : 12 }

    private func words(_ text: String) -> UIView? {
        guard !text.isEmpty else { return nil }
        let view = UITableViewHeaderFooterView()
        var c = UIListContentConfiguration.groupedFooter()
        c.text = text
        c.textProperties.color = .pickSoft
        view.contentConfiguration = c
        return view
    }

    override func tableView(_ tableView: UITableView, cellForRowAt at: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "row", for: at), x = parts[at.section][at.row]
        var c = UIListContentConfiguration.subtitleCell()
        c.text = x.title
        c.textProperties.color = x.off ? .pickSoft : x.act ? .pickLink : .pickInk
        c.secondaryText = x.text.isEmpty ? nil : x.text
        c.secondaryTextProperties.color = .pickSoft
        c.secondaryTextProperties.font = .preferredFont(forTextStyle: .subheadline)
        c.textToSecondaryTextVerticalPadding = 2
        cell.contentConfiguration = c
        cell.configurationUpdateHandler = { cell, state in
            var b = UIBackgroundConfiguration.listGroupedCell()
            b.backgroundColor = state.isHighlighted || state.isSelected ? .pickDown : .pickCard
            cell.backgroundConfiguration = b
        }
        cell.accessoryType = x.off || x.act ? .none : .disclosureIndicator
        cell.accessibilityTraits = x.off ? [.button, .notEnabled] : .button
        return cell
    }
    override func tableView(_ tableView: UITableView, shouldHighlightRowAt at: IndexPath) -> Bool { !parts[at.section][at.row].off }
    override func tableView(_ tableView: UITableView, didSelectRowAt at: IndexPath) { end(parts[at.section][at.row].n) }
}
