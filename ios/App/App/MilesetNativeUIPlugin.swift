import UIKit
import Capacitor

/// Native iOS UI bridge for Mileset: alerts, action sheets, wheel date/time pickers, and pull-to-refresh.
@objc(MilesetNativeUIPlugin)
public class MilesetNativeUIPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetNativeUIPlugin"
    public let jsName = "MilesetNativeUI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "alert", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actionSheet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickDate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickTime", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRefreshEnabled", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endRefresh", returnType: CAPPluginReturnPromise)
    ]

    private var refreshControl: UIRefreshControl?
    private var refreshTimeoutWork: DispatchWorkItem?
    private var pickerCall: CAPPluginCall?

    private static let refreshTint = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(white: 0.35, alpha: 0.9)
            : UIColor(white: 0.72, alpha: 0.9)
    }

    override public func load() {
        super.load()
        DispatchQueue.main.async { [weak self] in
            self?.configureRefreshControl(enabled: false)
        }
    }

    private func topPresenter() -> UIViewController? {
        var vc = bridge?.viewController
        while let presented = vc?.presentedViewController, !presented.isBeingDismissed {
            vc = presented
        }
        return vc
    }

    private func currentInterfaceStyle() -> UIUserInterfaceStyle {
        bridge?.viewController?.overrideUserInterfaceStyle ?? .unspecified
    }

    @objc func alert(_ call: CAPPluginCall) {
        presentAlertController(call, style: .alert)
    }

    @objc func actionSheet(_ call: CAPPluginCall) {
        presentAlertController(call, style: .actionSheet)
    }

    private func presentAlertController(_ call: CAPPluginCall, style: UIAlertController.Style) {
        let title = call.getString("title")
        let message = call.getString("message")
        let cancelTitle = call.getString("cancelTitle") ?? "Cancel"
        let actionsRaw = call.getArray("actions", [String: Any].self) ?? []
        let inputConfig = style == .alert ? call.getObject("input") : nil

        DispatchQueue.main.async { [weak self] in
            guard let self = self, let presenter = self.topPresenter() else {
                call.reject("No active view controller")
                return
            }

            let controller = UIAlertController(title: title, message: message, preferredStyle: style)
            controller.overrideUserInterfaceStyle = self.currentInterfaceStyle()

            if let inputConfig = inputConfig {
                controller.addTextField { tf in
                    tf.placeholder = inputConfig["placeholder"] as? String
                    tf.text = inputConfig["text"] as? String
                    tf.clearButtonMode = .whileEditing
                }
            }

            var hasCancel = false
            for (index, item) in actionsRaw.enumerated() {
                guard let actionTitle = item["title"] as? String, !actionTitle.isEmpty else { continue }
                let actionId = (item["id"] as? String) ?? String(index)
                let styleStr = (item["style"] as? String) ?? "default"
                let actionStyle: UIAlertAction.Style = styleStr == "destructive" ? .destructive : (styleStr == "cancel" ? .cancel : .default)
                if actionStyle == .cancel { hasCancel = true }

                let action = UIAlertAction(title: actionTitle, style: actionStyle) { _ in
                    var result: [String: Any] = [
                        "id": actionId,
                        "cancelled": actionStyle == .cancel
                    ]
                    if let text = controller.textFields?.first?.text {
                        result["value"] = text
                    }
                    call.resolve(result)
                }
                controller.addAction(action)
            }

            if style == .actionSheet && !hasCancel {
                controller.addAction(UIAlertAction(title: cancelTitle, style: .cancel) { _ in
                    call.resolve(["id": "cancel", "cancelled": true])
                })
            } else if style == .alert && controller.actions.isEmpty {
                controller.addAction(UIAlertAction(title: "OK", style: .default) { _ in
                    call.resolve(["id": "ok", "cancelled": false])
                })
            }

            if let popover = controller.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.maxY - 40, width: 1, height: 1)
                popover.permittedArrowDirections = []
            }

            presenter.present(controller, animated: true)
        }
    }

    @objc func pickDate(_ call: CAPPluginCall) {
        presentPicker(call, mode: .date)
    }

    @objc func pickTime(_ call: CAPPluginCall) {
        presentPicker(call, mode: .time)
    }

    private func presentPicker(_ call: CAPPluginCall, mode: UIDatePicker.Mode) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let presenter = self.topPresenter() else {
                call.reject("No active view controller")
                return
            }
            if let existing = self.pickerCall {
                existing.resolve(["cancelled": true])
                self.pickerCall = nil
            }
            self.pickerCall = call

            let title = call.getString("title") ?? (mode == .time ? "Select Time" : "Select Date")
            let value = call.getString("value") ?? ""
            let minStr = call.getString("min") ?? ""
            let maxStr = call.getString("max") ?? ""

            let sheet = MilesetDatePickerViewController(
                mode: mode,
                pickerTitle: title,
                initialValue: value,
                minValue: minStr,
                maxValue: maxStr,
                interfaceStyle: self.currentInterfaceStyle()
            ) { [weak self] picked in
                guard let self = self, let active = self.pickerCall else { return }
                self.pickerCall = nil
                if let picked = picked {
                    active.resolve(["value": picked, "cancelled": false])
                } else {
                    active.resolve(["cancelled": true])
                }
            }

            sheet.modalPresentationStyle = .pageSheet
            if let sp = sheet.sheetPresentationController {
                if #available(iOS 16.0, *) {
                    sp.detents = [.custom { _ in 300 }]
                } else {
                    sp.detents = [.medium()]
                }
                sp.prefersGrabberVisible = true
                sp.preferredCornerRadius = 24
            }
            presenter.present(sheet, animated: true)
        }
    }

    @objc func setRefreshEnabled(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async { [weak self] in
            self?.configureRefreshControl(enabled: enabled)
            call.resolve()
        }
    }

    @objc func endRefresh(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.stopRefreshing()
            call.resolve()
        }
    }

    private func configureRefreshControl(enabled: Bool) {
        guard let scrollView = bridge?.webView?.scrollView else { return }
        if enabled {
            scrollView.bounces = true
            scrollView.alwaysBounceVertical = true
            if refreshControl == nil {
                let rc = UIRefreshControl()
                rc.tintColor = MilesetNativeUIPlugin.refreshTint
                rc.addTarget(self, action: #selector(handlePullToRefresh(_:)), for: .valueChanged)
                refreshControl = rc
            }
            if scrollView.refreshControl == nil {
                scrollView.refreshControl = refreshControl
            }
        } else {
            stopRefreshing()
            if scrollView.refreshControl === refreshControl {
                scrollView.refreshControl = nil
            }
        }
    }

    private func stopRefreshing() {
        refreshTimeoutWork?.cancel()
        refreshTimeoutWork = nil
        if refreshControl?.isRefreshing == true {
            refreshControl?.endRefreshing()
        }
    }

    @objc private func handlePullToRefresh(_ sender: UIRefreshControl) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        guard let webView = bridge?.webView else {
            sender.endRefreshing()
            return
        }
        refreshTimeoutWork?.cancel()
        let timeout = DispatchWorkItem { [weak self] in
            self?.stopRefreshing()
        }
        refreshTimeoutWork = timeout
        DispatchQueue.main.asyncAfter(deadline: .now() + 15, execute: timeout)

        webView.callAsyncJavaScript(
            "if (window.__nativeRefresh) { await window.__nativeRefresh({ nativeHaptic: true }); } return true;",
            arguments: [:],
            in: nil,
            in: .page
        ) { [weak self] _ in
            DispatchQueue.main.async {
                self?.stopRefreshing()
            }
        }
    }
}

private final class MilesetDatePickerViewController: UIViewController, UIAdaptivePresentationControllerDelegate {
    private let mode: UIDatePicker.Mode
    private let pickerTitle: String
    private let initialValue: String
    private let minValue: String
    private let maxValue: String
    private let interfaceStyle: UIUserInterfaceStyle
    private let onComplete: (String?) -> Void

    private let datePicker = UIDatePicker()
    private var completed = false

    private static let dateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let timeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "HH:mm"
        return f
    }()

    private static let accentTint = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 161.0 / 255.0, green: 29.0 / 255.0, blue: 35.0 / 255.0, alpha: 1.0)
            : UIColor(red: 224.0 / 255.0, green: 82.0 / 255.0, blue: 88.0 / 255.0, alpha: 1.0)
    }

    init(
        mode: UIDatePicker.Mode,
        pickerTitle: String,
        initialValue: String,
        minValue: String,
        maxValue: String,
        interfaceStyle: UIUserInterfaceStyle,
        onComplete: @escaping (String?) -> Void
    ) {
        self.mode = mode
        self.pickerTitle = pickerTitle
        self.initialValue = initialValue
        self.minValue = minValue
        self.maxValue = maxValue
        self.interfaceStyle = interfaceStyle
        self.onComplete = onComplete
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        overrideUserInterfaceStyle = interfaceStyle
        view.backgroundColor = .secondarySystemGroupedBackground
        presentationController?.delegate = self

        let header = UIView()
        header.translatesAutoresizingMaskIntoConstraints = false

        let cancelButton = UIButton(type: .system)
        cancelButton.setTitle("Cancel", for: .normal)
        cancelButton.titleLabel?.font = UIFont.systemFont(ofSize: 17, weight: .regular)
        cancelButton.tintColor = .secondaryLabel
        cancelButton.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
        cancelButton.translatesAutoresizingMaskIntoConstraints = false

        let titleLabel = UILabel()
        titleLabel.text = pickerTitle
        titleLabel.font = UIFont.systemFont(ofSize: 17, weight: .semibold)
        titleLabel.textColor = .label
        titleLabel.textAlignment = .center
        titleLabel.adjustsFontSizeToFitWidth = true
        titleLabel.minimumScaleFactor = 0.8
        titleLabel.translatesAutoresizingMaskIntoConstraints = false

        let doneButton = UIButton(type: .system)
        doneButton.setTitle("Done", for: .normal)
        doneButton.titleLabel?.font = UIFont.systemFont(ofSize: 17, weight: .semibold)
        doneButton.tintColor = MilesetDatePickerViewController.accentTint
        doneButton.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)
        doneButton.translatesAutoresizingMaskIntoConstraints = false

        let divider = UIView()
        divider.backgroundColor = .separator
        divider.translatesAutoresizingMaskIntoConstraints = false

        header.addSubview(cancelButton)
        header.addSubview(titleLabel)
        header.addSubview(doneButton)
        header.addSubview(divider)

        datePicker.datePickerMode = mode
        datePicker.preferredDatePickerStyle = .wheels
        datePicker.translatesAutoresizingMaskIntoConstraints = false
        let fmt = mode == .time ? MilesetDatePickerViewController.timeFormatter : MilesetDatePickerViewController.dateFormatter
        if !initialValue.isEmpty, let d = fmt.date(from: initialValue) {
            datePicker.date = d
        }
        if mode == .date {
            if !minValue.isEmpty, let d = fmt.date(from: minValue) {
                datePicker.minimumDate = d
            }
            if !maxValue.isEmpty, let d = fmt.date(from: maxValue) {
                datePicker.maximumDate = d
            }
        }

        view.addSubview(header)
        view.addSubview(datePicker)

        NSLayoutConstraint.activate([
            header.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
            header.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            header.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            header.heightAnchor.constraint(equalToConstant: 46),

            cancelButton.leadingAnchor.constraint(equalTo: header.leadingAnchor, constant: 16),
            cancelButton.centerYAnchor.constraint(equalTo: header.centerYAnchor),

            doneButton.trailingAnchor.constraint(equalTo: header.trailingAnchor, constant: -16),
            doneButton.centerYAnchor.constraint(equalTo: header.centerYAnchor),

            titleLabel.leadingAnchor.constraint(greaterThanOrEqualTo: cancelButton.trailingAnchor, constant: 12),
            titleLabel.trailingAnchor.constraint(lessThanOrEqualTo: doneButton.leadingAnchor, constant: -12),
            titleLabel.centerXAnchor.constraint(equalTo: header.centerXAnchor),
            titleLabel.centerYAnchor.constraint(equalTo: header.centerYAnchor),

            divider.leadingAnchor.constraint(equalTo: header.leadingAnchor),
            divider.trailingAnchor.constraint(equalTo: header.trailingAnchor),
            divider.bottomAnchor.constraint(equalTo: header.bottomAnchor),
            divider.heightAnchor.constraint(equalToConstant: 1.0 / UIScreen.main.scale),

            datePicker.topAnchor.constraint(equalTo: header.bottomAnchor, constant: 4),
            datePicker.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 8),
            datePicker.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -8),
            datePicker.bottomAnchor.constraint(lessThanOrEqualTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -8)
        ])
    }

    @objc private func cancelTapped() {
        finish(with: nil)
        dismiss(animated: true)
    }

    @objc private func doneTapped() {
        let fmt = mode == .time ? MilesetDatePickerViewController.timeFormatter : MilesetDatePickerViewController.dateFormatter
        finish(with: fmt.string(from: datePicker.date))
        dismiss(animated: true)
    }

    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finish(with: nil)
    }

    private func finish(with value: String?) {
        guard !completed else { return }
        completed = true
        onComplete(value)
    }
}
