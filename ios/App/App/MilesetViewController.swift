import UIKit
import WebKit
import Capacitor

class MilesetViewController: CAPBridgeViewController {
    private var textSizeUserScript: WKUserScript?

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
            installTextSizeScript(in: webView)
        }
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIContentSizeCategory.didChangeNotification, object: nil)
    }

    @objc private func textSizeChanged() {
        guard let webView else { return }
        installTextSizeScript(in: webView)
        webView.evaluateJavaScript(textSizeScript)
    }

    private func installTextSizeScript(in webView: WKWebView) {
        let controller = webView.configuration.userContentController
        if let previous = textSizeUserScript {
            let otherScripts = controller.userScripts.filter { $0 !== previous }
            controller.removeAllUserScripts()
            otherScripts.forEach { controller.addUserScript($0) }
        }
        let script = WKUserScript(source: textSizeScript, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        controller.addUserScript(script)
        textSizeUserScript = script
    }

    // Scale text inside the layout. WKWebView.pageZoom leaves the layout wider and taller than
    // the visible viewport, so iOS can pan the whole page, including fixed toolbars.
    private var textSizeScript: String {
        let percent: Int
        switch UIApplication.shared.preferredContentSizeCategory {
        case .extraSmall: percent = 94
        case .small: percent = 97
        case .extraLarge: percent = 106
        case .extraExtraLarge: percent = 112
        case .extraExtraExtraLarge: percent = 118
        case .accessibilityMedium, .accessibilityLarge, .accessibilityExtraLarge,
             .accessibilityExtraExtraLarge, .accessibilityExtraExtraExtraLarge: percent = 124
        default: percent = 100
        }
        return """
        (() => {
          const apply = () => document.documentElement.style.fontSize = "\(percent)%";
          if (document.documentElement) apply();
          else {
            const observer = new MutationObserver(() => {
              if (document.documentElement) {
                observer.disconnect();
                apply();
              }
            });
            observer.observe(document, {childList: true});
          }
        })()
        """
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
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise)
    ]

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
