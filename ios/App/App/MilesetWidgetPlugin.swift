import Foundation
import Capacitor
import WidgetKit

// Home and lock screen widget (Build 13): the page hands over two weeks of finished text (index.html, wgData). It's kept in the
// App Group both sides can read, and iOS is asked to redraw the widget. ios/App/MilesetWidget/MilesetWidget.swift draws it.
@objc(MilesetWidgetPlugin)
public class MilesetWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetWidgetPlugin"
    public let jsName = "MilesetWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private static let group = "group.com.milesetapp.app"
    private static let key = "widget.v1"

    @objc func set(_ call: CAPPluginCall) {
        guard let json = call.getString("json"), json.utf8.count < 64_000 else { call.reject("Nothing to show"); return }
        save(json, call)
    }

    @objc func clear(_ call: CAPPluginCall) { save(nil, call) }

    private func save(_ json: String?, _ call: CAPPluginCall) {
        guard let store = UserDefaults(suiteName: Self.group) else { call.reject("No App Group"); return }
        if store.string(forKey: Self.key) != json {
            if let json { store.set(json, forKey: Self.key) } else { store.removeObject(forKey: Self.key) }
            WidgetCenter.shared.reloadAllTimelines()
        }
        call.resolve()
    }
}
