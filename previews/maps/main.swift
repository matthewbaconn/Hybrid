// PREVIEW ONLY: asks Apple Maps (no key needed inside an app) for walking routes and for map pictures.
import UIKit
import MapKit
let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
func log(_ s: String) { print(s); let u = docs.appendingPathComponent("log.txt"); let old = (try? String(contentsOf: u, encoding: .utf8)) ?? ""; try? (old + s + "\n").write(to: u, atomically: true, encoding: .utf8) }
struct R: Codable { var x, y, w, h, W, H: Double }
let ways: [String: [(Double, Double)]] = [
  "mall": [(38.8893, -77.0492), (38.8909, -77.0365), (38.8911, -77.0200), (38.8899, -77.0131), (38.8884, -77.0200), (38.8880, -77.0330), (38.8814, -77.0365), (38.8700, -77.0270), (38.8545, -77.0215), (38.8690, -77.0330), (38.8837, -77.0443), (38.8893, -77.0492)],
  "river": [(38.8885, -77.0500), (38.8855, -77.0580), (38.8960, -77.0650), (38.9020, -77.0700), (38.9048, -77.0640), (38.9010, -77.0570), (38.8885, -77.0500)]]
@MainActor func work() async {
  let ju = docs.appendingPathComponent("rects.json")
  if let d = try? Data(contentsOf: ju), let rs = try? JSONDecoder().decode([String: R].self, from: d) {
    for (name, r) in rs { for style in ["standard", "satellite", "hybrid"] { for dark in [false, true] where !(style != "standard" && dark) {
      let o = MKMapSnapshotter.Options(); let k = MKMapSize.world.width
      o.mapRect = MKMapRect(x: r.x * k, y: r.y * k, width: r.w * k, height: r.h * k); o.size = CGSize(width: r.W, height: r.H)
      let c: MKMapConfiguration = style == "standard" ? MKStandardMapConfiguration(elevationStyle: .flat) : style == "satellite" ? MKImageryMapConfiguration(elevationStyle: .flat) : MKHybridMapConfiguration(elevationStyle: .flat)
      if let q = c as? MKStandardMapConfiguration { q.pointOfInterestFilter = .excludingAll }; if let q = c as? MKHybridMapConfiguration { q.pointOfInterestFilter = .excludingAll }
      o.preferredConfiguration = c; o.traitCollection = UITraitCollection(traitsFrom: [UIScreen.main.traitCollection, UITraitCollection(userInterfaceStyle: dark ? .dark : .light)]); log("scale \(o.traitCollection.displayScale) \(UIScreen.main.scale)")
      do { let s = try await MKMapSnapshotter(options: o).start(); let n = "\(name)-\(style)-\(dark ? "dark" : "light").png"; try s.image.pngData()!.write(to: docs.appendingPathComponent(n)); log("\(n) \(s.image.size) @\(s.image.scale)") } catch { log("FAIL \(name) \(style) \(error)") }
    } } }
  } else {
    var out: [String: [[Double]]] = [:]
    for (n, w) in ways { var pts: [[Double]] = []
      for i in 1..<w.count { let q = MKDirections.Request(); q.transportType = .walking
        q.source = MKMapItem(placemark: MKPlacemark(coordinate: .init(latitude: w[i-1].0, longitude: w[i-1].1))); q.destination = MKMapItem(placemark: MKPlacemark(coordinate: .init(latitude: w[i].0, longitude: w[i].1)))
        do { let r = try await MKDirections(request: q).calculate(); let p = r.routes[0].polyline; var c = [CLLocationCoordinate2D](repeating: .init(), count: p.pointCount); p.getCoordinates(&c, range: NSRange(location: 0, length: p.pointCount)); pts += c.map { [$0.latitude, $0.longitude] } } catch { log("route \(n) \(i) \(error)"); pts += [[w[i-1].0, w[i-1].1], [w[i].0, w[i].1]] } }
      out[n] = pts; log("\(n) \(pts.count) points") }
    try? JSONEncoder().encode(out).write(to: docs.appendingPathComponent("routes.json"))
  }
  try? "done".write(to: docs.appendingPathComponent("done"), atomically: true, encoding: .utf8)
}
class AD: UIResponder, UIApplicationDelegate { var window: UIWindow?
  func application(_ a: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool { let w = UIWindow(frame: UIScreen.main.bounds); w.rootViewController = UIViewController(); w.makeKeyAndVisible(); window = w; Task { await work() }; return true } }
UIApplicationMain(CommandLine.argc, CommandLine.unsafeArgv, nil, NSStringFromClass(AD.self))
