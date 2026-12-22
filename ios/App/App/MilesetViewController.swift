import UIKit
import StoreKit
import WebKit
import Capacitor

class MilesetViewController: CAPBridgeViewController {
    // The app's two page colours (index.html: dark #07080B, Light Bone #F6F2EB). A dynamic colour follows the interface style
    // that MilesetAppearancePlugin sets, so the edges behind the page never flash the wrong colour.
    static let pageColor = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 246.0 / 255.0, green: 242.0 / 255.0, blue: 235.0 / 255.0, alpha: 1.0)
            : UIColor(red: 7.0 / 255.0, green: 8.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MilesetHealthKitPlugin())
        bridge?.registerPluginInstance(MilesetWatchPlugin())
        bridge?.registerPluginInstance(MilesetStoreKitPlugin())
        bridge?.registerPluginInstance(MilesetAppleAuthPlugin())
        bridge?.registerPluginInstance(MilesetGoogleAuthPlugin())
        bridge?.registerPluginInstance(MilesetAppearancePlugin())
        bridge?.registerPluginInstance(MilesetClipboardPlugin())
        bridge?.registerPluginInstance(MilesetMapPlugin())
        bridge?.registerPluginInstance(MilesetReviewPlugin())

        // Dark until the page says otherwise (Settings > Appearance can pick Light or System; see MilesetAppearancePlugin).
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = MilesetViewController.pageColor
        if let webView = webView {
            webView.isOpaque = false
            webView.backgroundColor = MilesetViewController.pageColor
            webView.scrollView.backgroundColor = MilesetViewController.pageColor
            // Dec 19 (build 11, the Mac's review): the page bounces at its ends like every iOS list, and pulling down at the top
            // is the native refresh control (it runs the page's own refresh, window.__nativeRefresh, and stops when that's done)
            webView.scrollView.bounces = true
            webView.scrollView.alwaysBounceVertical = true
            webView.scrollView.alwaysBounceHorizontal = false
            let refresh = UIRefreshControl()
            refresh.tintColor = UIColor(white: 0.62, alpha: 1.0)
            refresh.addTarget(self, action: #selector(pulledToRefresh(_:)), for: .valueChanged)
            webView.scrollView.refreshControl = refresh
            webView.scrollView.contentInsetAdjustmentBehavior = .never
            // Dec 22: iOS 26 can soften what scrolls under the screen's edges, over the page's own top and bottom bars. The page draws
            // its own solid bars, so that effect is off and their titles and icons stay sharp. Older Xcodes don't know it.
            #if compiler(>=6.2)
            if #available(iOS 26.0, *) {
                webView.scrollView.topEdgeEffect.isHidden = true
                webView.scrollView.bottomEdgeEffect.isHidden = true
            }
            #endif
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

    @objc private func pulledToRefresh(_ sender: UIRefreshControl) {
        guard let webView = webView else { sender.endRefreshing(); return }
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        // the page's refresh resolves when the data is back (or straight away when a sheet or sign-in is open); 20 s at most
        let done: () -> Void = { [weak sender] in DispatchQueue.main.async { if sender?.isRefreshing == true { sender?.endRefreshing() } } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 20, execute: done)
        webView.callAsyncJavaScript("if (window.__nativeRefresh) { await window.__nativeRefresh(); } return true;",
                                    arguments: [:], in: nil, in: .page) { _ in done() }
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
        // Dec 21 (Build 11 simulator test): uncapped, the largest Accessibility sizes reached 3.1x and pushed the Plan
        // cards' buttons and the Settings gear off the screen. 1.75x (between Accessibility Medium and Large) still
        // grows every step up to there; above it the text stays at 1.75x.
        return min(MilesetViewController.maxTextScale, Double(bodyPt / basePt))
    }

    static let maxTextScale = 1.75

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
            // Dec 21 (simulator, third pass): the window behind the page shows through the keyboard's rounded corners, so it
            // takes the same style and page colour (it was black in Light)
            if let w = self.bridge?.viewController?.view.window {
                w.overrideUserInterfaceStyle = ui
                w.backgroundColor = MilesetViewController.pageColor
            }
            call.resolve()
        }
    }
}

// Dec 21: Copy on the share screen (share.js). Puts the picture on the iPhone's clipboard as the PNG itself, not a UIImage, so its
// see-through parts are kept as they were drawn. It only writes, so iOS shows no paste prompt.
@objc(MilesetClipboardPlugin)
public class MilesetClipboardPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetClipboardPlugin"
    public let jsName = "MilesetClipboard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "image", returnType: CAPPluginReturnPromise)
    ]

    @objc func image(_ call: CAPPluginCall) {
        guard let text = call.getString("data"), let png = Data(base64Encoded: text), png.starts(with: [0x89, 0x50, 0x4E, 0x47]) else {
            call.reject("no picture")
            return
        }
        DispatchQueue.main.async {
            UIPasteboard.general.setData(png, forPasteboardType: "public.png")
            call.resolve()
        }
    }
}

// Apple's own star rating popup (Build 11, Dec 22). The page picks the moment (rateTry in index.html); iOS decides whether to
// show it, at most three times a year, and never says whether it did. In TestFlight it never shows, so that answers
// asked: false and the page doesn't count it. App Store and Xcode builds answer asked: true.
@objc(MilesetReviewPlugin)
public class MilesetReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetReviewPlugin"
    public let jsName = "MilesetReview"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)]

    private static var isTestFlight: Bool {
        #if DEBUG
        return false
        #else
        return Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt"
        #endif
    }

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard !MilesetReviewPlugin.isTestFlight,
                  let scene = self.bridge?.viewController?.view.window?.windowScene,
                  scene.activationState == .foregroundActive else { call.resolve(["asked": false]); return }
            if #available(iOS 16.0, *) { AppStore.requestReview(in: scene) } else { SKStoreReviewController.requestReview(in: scene) }
            call.resolve(["asked": true])
        }
    }
}
