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
            applyTextSize()
        }
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIContentSizeCategory.didChangeNotification, object: nil)
    }

    @objc private func textSizeChanged() { applyTextSize() }

    // iPhone Settings > Display & Brightness > Text Size (and Larger Text): the whole page scales a little with it, the way
    // native apps grow their text. The default size stays at 100%; the biggest sizes stop at 124% so every screen still fits.
    private func applyTextSize() {
        guard let webView = webView else { return }
        let zoom: CGFloat
        switch UIApplication.shared.preferredContentSizeCategory {
        case .extraSmall: zoom = 0.94
        case .small: zoom = 0.97
        case .extraLarge: zoom = 1.06
        case .extraExtraLarge: zoom = 1.12
        case .extraExtraExtraLarge: zoom = 1.18
        case .accessibilityMedium, .accessibilityLarge, .accessibilityExtraLarge,
             .accessibilityExtraExtraLarge, .accessibilityExtraExtraExtraLarge: zoom = 1.24
        default: zoom = 1.0
        }
        if webView.pageZoom != zoom { webView.pageZoom = zoom }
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
