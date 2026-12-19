import UIKit
import WebKit
import Capacitor

class MilesetViewController: CAPBridgeViewController {
    // The app's two page colours (index.html: dark #07080B, Light #F2F2F7). A dynamic colour follows the interface style
    // that MilesetAppearancePlugin sets, so the edges behind the page never flash the wrong colour.
    static let pageColor = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 242.0 / 255.0, green: 242.0 / 255.0, blue: 247.0 / 255.0, alpha: 1.0)
            : UIColor(red: 7.0 / 255.0, green: 8.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MilesetHealthKitPlugin())
        bridge?.registerPluginInstance(MilesetStoreKitPlugin())
        bridge?.registerPluginInstance(MilesetAppleAuthPlugin())
        bridge?.registerPluginInstance(MilesetGoogleAuthPlugin())
        bridge?.registerPluginInstance(MilesetAppearancePlugin())

        // Dark until the page says otherwise (Settings > Appearance can pick Light or System; see MilesetAppearancePlugin).
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = MilesetViewController.pageColor
        if let webView = webView {
            webView.isOpaque = false
            webView.backgroundColor = MilesetViewController.pageColor
            webView.scrollView.backgroundColor = MilesetViewController.pageColor
            webView.scrollView.bounces = false
            webView.scrollView.alwaysBounceVertical = false
            webView.scrollView.alwaysBounceHorizontal = false
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            // Native feel (Dec 11): no pinch zoom and no link preview pop-ups on a long press, like Strava or Runna.
            webView.scrollView.pinchGestureRecognizer?.isEnabled = false
            webView.allowsLinkPreview = false
            if webView.pageZoom != 1.0 { webView.pageZoom = 1.0 }
            applyTextSize(force: true)
        }
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIContentSizeCategory.didChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
        super.traitCollectionDidChange(previousTraitCollection)
        if previousTraitCollection?.preferredContentSizeCategory != traitCollection.preferredContentSizeCategory {
            applyTextSize()
        }
    }

    private var appliedTextScale: Double?

    @objc private func textSizeChanged() { applyTextSize() }

    private static func textScale(for category: UIContentSizeCategory) -> Double {
        let traits = UITraitCollection(preferredContentSizeCategory: category)
        let bodyPt = UIFont.preferredFont(forTextStyle: .body, compatibleWith: traits).pointSize
        let basePt = UIFont.preferredFont(forTextStyle: .body, compatibleWith: UITraitCollection(preferredContentSizeCategory: .large)).pointSize
        guard basePt > 0 else { return 1.0 }
        return Double(bodyPt / basePt)
    }

    // iPhone Settings > Display & Brightness > Text Size (and Larger Text): scale root rem font size instead of
    // webView.pageZoom so text grows/shrinks with Dynamic Type while the viewport stays exact device width and centered.
    private func applyTextSize(force: Bool = false) {
        guard let webView = webView else { return }
        if webView.pageZoom != 1.0 { webView.pageZoom = 1.0 }
        let category = UIApplication.shared.preferredContentSizeCategory
        let scale = MilesetViewController.textScale(for: category)
        if !force && appliedTextScale == scale { return }
        appliedTextScale = scale

        let rootPx = String(format: "%.4gpx", 16.0 * scale)
        let js = """
        /* mileset-text-scale */
        (function(){
          var root = document.documentElement;
          if (root) root.style.fontSize = "\(rootPx)";
          window.__milesetTextScale = \(scale);
          if (typeof tabLens === "function") tabLens(true);
          if (typeof fitHs === "function") fitHs();
        })();
        """

        let controller = webView.configuration.userContentController
        let existing = controller.userScripts.filter { !$0.source.contains("mileset-text-scale") }
        controller.removeAllUserScripts()
        for script in existing { controller.addUserScript(script) }
        controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.evaluateJavaScript(js, completionHandler: nil)
    }
}

// Settings > Appearance in the app: Dark (the default), Light, or System. The page calls set({style}) so the native parts
// (date and time pickers, menus, alerts, the Sign in with Apple sheet, the page edges) match the page instead of always
// being dark. "system" lets them follow the phone, and the page follows it too through prefers-color-scheme.
@objc(MilesetAppearancePlugin)
public class MilesetAppearancePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetAppearancePlugin"
    public let jsName = "MilesetAppearance"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise)
    ]

    // Dec 18: "Turn on notifications" for a member who said Don't Allow. iOS never shows its prompt twice, so this opens
    // Mileset's own page in iPhone Settings (its Notifications page on iOS 16+), where they can allow them.
    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            var target = UIApplication.openSettingsURLString
            if #available(iOS 16.0, *) { target = UIApplication.openNotificationSettingsURLString }
            guard let url = URL(string: target) else { call.reject("no settings url"); return }
            UIApplication.shared.open(url, options: [:]) { ok in ok ? call.resolve() : call.reject("couldn't open settings") }
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let style = call.getString("style") ?? "dark"
        DispatchQueue.main.async {
            let ui: UIUserInterfaceStyle = style == "light" ? .light : (style == "system" ? .unspecified : .dark)
            if self.bridge?.viewController?.overrideUserInterfaceStyle != ui {
                self.bridge?.viewController?.overrideUserInterfaceStyle = ui
            }
            call.resolve()
        }
    }
}
