import Foundation
import Capacitor
import MapKit
import UIKit

// The map under a route (Dec 22, 2026, option A): Apple's own map, always light, handed to the page as a picture of exactly the
// area on screen. The page keeps drawing the route, the mile dots and the gestures on top. Built into iOS, so it needs no key,
// and the only thing Apple gets is which area to draw, never who asked or the route itself.
@objc(MilesetMapPlugin)
public class MilesetMapPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetMapPlugin"
    public let jsName = "MilesetMap"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "snapshot", returnType: CAPPluginReturnPromise)
    ]

    // snapshot({x, y, w, h: the area as a share of the whole world map (0 to 1, web Mercator, which MapKit uses too),
    //           width, height: points, scale: 1 to 3, type: "standard" | "satellite" | "hybrid"}) -> {image: "data:image/jpeg;base64,..."}
    @objc func snapshot(_ call: CAPPluginCall) {
        guard let x = call.getDouble("x"), let y = call.getDouble("y"), let w = call.getDouble("w"), let h = call.getDouble("h"),
              let width = call.getDouble("width"), let height = call.getDouble("height"),
              [x, y, w, h].allSatisfy({ $0.isFinite }), w > 0, h > 0, w <= 1, h <= 1,
              (2...2400).contains(width), (2...2400).contains(height) else {
            call.reject("bad map area")
            return
        }
        let scale = min(3, max(1, call.getDouble("scale") ?? 2))
        let type = call.getString("type") ?? "standard"
        DispatchQueue.main.async {
            let options = MKMapSnapshotter.Options()
            let world = MKMapSize.world
            options.mapRect = MKMapRect(x: x * world.width, y: y * world.height, width: w * world.width, height: h * world.height)
            options.size = CGSize(width: width, height: height)
            switch type {
            case "satellite": options.mapType = .satellite
            case "hybrid": options.mapType = .hybrid
            default: options.mapType = .standard
            }
            options.pointOfInterestFilter = .excludingAll
            options.showsBuildings = false
            // based on the screen's own traits: a bare one has no scale and MapKit refuses it
            options.traitCollection = UITraitCollection(traitsFrom: [
                UIScreen.main.traitCollection,
                UITraitCollection(displayScale: CGFloat(scale)),
                UITraitCollection(userInterfaceStyle: .light)
            ])
            MKMapSnapshotter(options: options).start(with: DispatchQueue.global(qos: .userInitiated)) { snapshot, error in
                guard let data = snapshot?.image.jpegData(compressionQuality: 0.86) else {
                    call.reject(error?.localizedDescription ?? "no map")
                    return
                }
                call.resolve(["image": "data:image/jpeg;base64," + data.base64EncodedString()])
            }
        }
    }
}
