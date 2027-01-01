import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = MilesetViewController()
        window?.overrideUserInterfaceStyle = .dark   // the page switches it with its theme (MilesetAppearancePlugin)
        // Apple's calendars and wheels open over the page and take the window's colour: the app's red, not Apple's blue (--accent-2)
        window?.tintColor = UIColor { $0.userInterfaceStyle == .light
            ? UIColor(red: 168.0 / 255.0, green: 31.0 / 255.0, blue: 35.0 / 255.0, alpha: 1.0)
            : UIColor(red: 240.0 / 255.0, green: 78.0 / 255.0, blue: 83.0 / 255.0, alpha: 1.0) }
        window?.backgroundColor = MilesetViewController.pageColor
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
