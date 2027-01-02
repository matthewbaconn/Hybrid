import UIKit
import StoreKit
import WebKit
import Capacitor
import CoreHaptics

class MilesetViewController: CAPBridgeViewController {
    // The app's two page colours (index.html: dark #07080B, Light Bone #F6F2EB). A dynamic colour follows the interface style
    // that MilesetAppearancePlugin sets, so the edges behind the page never flash the wrong colour.
    static let pageColor = UIColor { traits in
        traits.userInterfaceStyle == .light
            ? UIColor(red: 246.0 / 255.0, green: 242.0 / 255.0, blue: 235.0 / 255.0, alpha: 1.0)
            : UIColor(red: 7.0 / 255.0, green: 8.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
    }

    // The camera, the share sheet and Safari open from here. With one of Apple's slide-ups up (MilesetSheetPlugin) they open over it,
    // and closing them closes only them.
    override func present(_ next: UIViewController, animated: Bool, completion: (() -> Void)? = nil) {
        if let up = presentedViewController, up.isBeingDismissed, let on = up.transitionCoordinator {   // the + is still on its way down when the camera it opened comes
            on.animate(alongsideTransition: nil) { [weak self] _ in self?.present(next, animated: animated, completion: completion) }
            return
        }
        if let up = presentedViewController, up !== next, !up.isBeingDismissed { up.present(next, animated: animated, completion: completion) } else { super.present(next, animated: animated, completion: completion) }
    }
    override func dismiss(animated: Bool, completion: (() -> Void)? = nil) {
        if let up = presentedViewController, up.presentedViewController != nil, !up.isBeingDismissed { up.dismiss(animated: animated, completion: completion) } else { super.dismiss(animated: animated, completion: completion) }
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
        bridge?.registerPluginInstance(MilesetWidgetPlugin())
        bridge?.registerPluginInstance(MilesetUpdatePlugin())
        bridge?.registerPluginInstance(MilesetHapticsPlugin())
        bridge?.registerPluginInstance(MilesetRunPlugin())
        bridge?.registerPluginInstance(MilesetBarPlugin())
        bridge?.registerPluginInstance(MilesetAskPlugin())
        bridge?.registerPluginInstance(MilesetSheetPlugin())
        bridge?.registerPluginInstance(MilesetPagesPlugin())

        // Dark until the page says otherwise (Settings > Appearance can pick Light or System; see MilesetAppearancePlugin).
        overrideUserInterfaceStyle = .dark
        view.backgroundColor = MilesetViewController.pageColor
        if let webView = webView {
            webView.isOpaque = false
            webView.backgroundColor = MilesetViewController.pageColor
            webView.scrollView.backgroundColor = MilesetViewController.pageColor
            holdLaunchScreen(webView)
            // The page bounces at its ends like every iOS list. Pulling down at the top is the page's own refresh (index.html, #ptr):
            // iOS's refresh control pulled the fixed coach and tab bars down with the page and turned behind the clock (Dec 22).
            webView.scrollView.bounces = true
            webView.scrollView.alwaysBounceVertical = true
            webView.scrollView.alwaysBounceHorizontal = false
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
            applySolidBars()
        }
        NotificationCenter.default.addObserver(self, selector: #selector(applySolidBars),
                                               name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIContentSizeCategory.didChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(textSizeChanged),
                                               name: UIApplication.didBecomeActiveNotification, object: nil)
    }

    // The app opens on the logo's red screen (Dec 28). The web view shows nothing until the page has drawn, so the launch picture stays
    // under it until then: red into red, never a black or cream flash between them. The page's first MilesetAppearance.set takes it away.
    private var launchView: UIImageView?
    private func holdLaunchScreen(_ webView: WKWebView) {
        let v = UIImageView(image: UIImage(named: "Splash"))
        v.contentMode = .scaleAspectFill
        v.clipsToBounds = true
        v.frame = webView.bounds
        v.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.insertSubview(v, at: 0)
        webView.scrollView.backgroundColor = .clear
        launchView = v
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in self?.dropLaunchScreen() }
    }
    func dropLaunchScreen() {
        guard let v = launchView else { return }
        launchView = nil
        webView?.scrollView.backgroundColor = MilesetViewController.pageColor
        v.removeFromSuperview()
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

    // iPhone Settings > Accessibility > Display & Text Size > Reduce Transparency: the page's frosted bottom bars turn solid
    // (html.solid-bars in index.html). Safari has no media query for it, so the app has to say so.
    @objc private func applySolidBars() {
        guard let webView = webView else { return }
        let on = UIAccessibility.isReduceTransparencyEnabled ? "true" : "false"
        let js = "/* mileset-solid-bars */ document.documentElement && document.documentElement.classList.toggle('solid-bars', \(on));"
        let controller = webView.configuration.userContentController
        let existing = controller.userScripts.filter { !$0.source.contains("mileset-solid-bars") }
        controller.removeAllUserScripts()
        for script in existing { controller.addUserScript(script) }
        controller.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        webView.evaluateJavaScript(js, completionHandler: nil)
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
            // a moment later, so the page has surely drawn (its own opening runs for over a second)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in (self?.bridge?.viewController as? MilesetViewController)?.dropLaunchScreen() }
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

// A finished workout or a new record has its own feel (Jan 1, 2027): three taps that climb, then a swell that fades. Nothing else uses
// it. Every other tap in the app is one of Apple's own (haptic() in index.html). A phone that can't play it answers with an error, and
// the page plays Apple's success instead.
@objc(MilesetHapticsPlugin)
public class MilesetHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetHapticsPlugin"
    public let jsName = "MilesetHaptics"
    public let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "finish", returnType: CAPPluginReturnPromise)]

    private var engine: CHHapticEngine?

    private static func events() -> [CHHapticEvent] {
        func p(_ intensity: Float, _ sharpness: Float) -> [CHHapticEventParameter] {
            [CHHapticEventParameter(parameterID: .hapticIntensity, value: intensity),
             CHHapticEventParameter(parameterID: .hapticSharpness, value: sharpness)]
        }
        return [CHHapticEvent(eventType: .hapticTransient, parameters: p(0.5, 0.4), relativeTime: 0),
                CHHapticEvent(eventType: .hapticTransient, parameters: p(0.75, 0.5), relativeTime: 0.13),
                CHHapticEvent(eventType: .hapticTransient, parameters: p(1.0, 0.7), relativeTime: 0.26),
                CHHapticEvent(eventType: .hapticContinuous, parameters: p(0.6, 0.2), relativeTime: 0.28, duration: 0.45)]
    }

    @objc func finish(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard CHHapticEngine.capabilitiesForHardware().supportsHaptics else { call.reject("no haptics"); return }
            do {
                let engine = try self.engine ?? CHHapticEngine()
                self.engine = engine
                engine.playsHapticsOnly = true          // never touches the member's music or the voice coach
                engine.isAutoShutdownEnabled = true
                let fade = CHHapticParameterCurve(parameterID: .hapticIntensityControl,
                                                  controlPoints: [.init(relativeTime: 0.28, value: 1), .init(relativeTime: 0.73, value: 0)],
                                                  relativeTime: 0)
                let pattern = try CHHapticPattern(events: MilesetHapticsPlugin.events(), parameterCurves: [fade])
                try engine.start()
                try engine.makePlayer(with: pattern).start(atTime: CHHapticTimeImmediate)
                call.resolve()
            } catch {
                self.engine = nil
                call.reject("couldn't play")
            }
        }
    }
}
