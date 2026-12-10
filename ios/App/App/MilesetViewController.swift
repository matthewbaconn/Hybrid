import UIKit
import WebKit
import Capacitor

class MilesetViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(MilesetHealthKitPlugin())
        bridge?.registerPluginInstance(MilesetStoreKitPlugin())
        bridge?.registerPluginInstance(MilesetAppleAuthPlugin())
        bridge?.registerPluginInstance(MilesetGoogleAuthPlugin())

        overrideUserInterfaceStyle = .dark
        let dark = UIColor(red: 7.0 / 255.0, green: 8.0 / 255.0, blue: 11.0 / 255.0, alpha: 1.0)
        view.backgroundColor = dark
        if let webView = webView {
            webView.overrideUserInterfaceStyle = .dark
            webView.isOpaque = false
            webView.backgroundColor = dark
            webView.scrollView.backgroundColor = dark
            webView.scrollView.bounces = false
            webView.scrollView.alwaysBounceVertical = false
            webView.scrollView.alwaysBounceHorizontal = false
            webView.scrollView.contentInsetAdjustmentBehavior = .never
        }
    }
}
