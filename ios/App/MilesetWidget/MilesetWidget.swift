import SwiftUI
import WidgetKit

// Home and lock screen widget (Boss, Dec 25, 2026, look B): today's workout and the calories left to eat.
// It never reaches the server. The app (index.html, wgData) hands it two weeks of finished text through the App Group, and this
// file only draws it, turning to the next day at midnight. Tapping opens Today; on the medium size, the calories open Food.

let widgetGroup = "group.com.milesetapp.app"
let widgetKey = "widget.v1"

// MARK: - What the app hands over

struct WidgetDay: Decodable, Equatable {
    var d: String
    var k: String
    var top: String
    var name: String
    var line: String?
    var full: String?
    var after: String?
    var big: String?
    var unit: String?
    var sub: String?
    var time: String?
    var cal: Int?
    var eat: Int?

    var left: Int? { cal.map { $0 - (eat ?? 0) } }
    var eatenShare: Double { guard let cal, cal > 0 else { return 0 }; return min(1, max(0, Double(eat ?? 0) / Double(cal))) }
}

struct WidgetFeed: Decodable {
    var v: Int
    var days: [WidgetDay]
    var msg: String?

    static func saved() -> WidgetFeed? {
        guard let json = UserDefaults(suiteName: widgetGroup)?.string(forKey: widgetKey),
              let feed = try? JSONDecoder().decode(WidgetFeed.self, from: Data(json.utf8)), feed.v == 1 else { return nil }
        return feed
    }
}

// MARK: - Timeline

struct DayEntry: TimelineEntry {
    let date: Date
    let day: WidgetDay?
    var message = "Open Mileset to see today's workout."

    static let sample = DayEntry(date: Date(), day: WidgetDay(d: "", k: "work", top: "Today", name: "1K repeats", line: "4.5 mi, 40 min", full: "4.5 mi, 40 min",
                                                             big: "4.5", unit: "mi", sub: "40 min", time: "7:00 AM", cal: 2560, eat: 1230))
}

struct DayProvider: TimelineProvider {
    func placeholder(in context: Context) -> DayEntry { .sample }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        let now = entries(from: Date()).first
        completion(context.isPreview && now?.day == nil ? .sample : now ?? .sample)   // the widget gallery always shows a real-looking day
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let now = Date(), list = entries(from: now)
        let tomorrow = Self.calendar.date(byAdding: .day, value: 1, to: Self.calendar.startOfDay(for: now)) ?? now.addingTimeInterval(86400)
        completion(Timeline(entries: list, policy: .after(tomorrow)))
    }

    // The app writes plain calendar days (2027-01-13), so they're matched in the Gregorian calendar whatever the phone is set to.
    static var calendar: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = .current; return c }

    static func key(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
    }

    /// Now, then one entry at each midnight for as long as the app's days last, then the line that asks to open the app.
    func entries(from now: Date) -> [DayEntry] {
        guard let feed = WidgetFeed.saved() else { return [DayEntry(date: now, day: nil)] }
        if feed.days.isEmpty, let msg = feed.msg, !msg.isEmpty { return [DayEntry(date: now, day: nil, message: msg)] }
        let start = Self.calendar.startOfDay(for: now)
        var out: [DayEntry] = []
        for i in 0..<15 {
            guard let midnight = Self.calendar.date(byAdding: .day, value: i, to: start) else { break }
            let day = feed.days.first { $0.d == Self.key(midnight) }
            out.append(DayEntry(date: i == 0 ? now : midnight, day: day))
            if day == nil { break }
        }
        return out
    }
}

// MARK: - Look

struct Palette {
    let card, ink, muted, accent, track, rule: Color

    static func color(_ hex: UInt32, _ opacity: Double = 1) -> Color {
        Color(.sRGB, red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255, opacity: opacity)
    }
    static let dark = Palette(card: color(0x14151A), ink: color(0xF6F2EB), muted: color(0xB9B3AA), accent: color(0xF04E53), track: color(0x2C2D34), rule: color(0xF6F2EB, 0.14))
    static let light = Palette(card: color(0xFFFFFF), ink: color(0x090A0D), muted: color(0x5E5952), accent: color(0xA81F23), track: color(0xE6E0D6), rule: color(0xD6CFC4))
    // Tinted or clear Home Screens and the Lock Screen: iOS picks the color, this only sets how strong each part is.
    static let plain = Palette(card: .clear, ink: .primary, muted: .primary.opacity(0.75), accent: .primary, track: .primary.opacity(0.25), rule: .primary.opacity(0.25))
}

func number(_ size: CGFloat) -> Font { .custom("Archivo-Bold", fixedSize: size) }
func grouped(_ n: Int) -> String { n.formatted(.number.grouping(.automatic).locale(Locale(identifier: "en_US"))) }

/// The Mileset M (Daniel's drawing, the same shape as tools/logo.mjs), as large as fits, centered.
struct Mark: Shape {
    func path(in rect: CGRect) -> Path {
        let k = min(rect.width / 354.77, rect.height / 266.04)
        let x0 = rect.midX - 354.77 * k / 2, y0 = rect.midY - 266.04 * k / 2
        func at(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x0 + x * k, y: y0 + y * k) }
        var p = Path()
        p.move(to: at(334.66, 0))
        p.addLine(to: at(278.17, 0))
        p.addCurve(to: at(250.77, 10.93), control1: at(267.97, 0), control2: at(258.16, 3.91))
        p.addLine(to: at(177.38, 75.47))
        p.addLine(to: at(104.75, 11.05))
        p.addCurve(to: at(77.23, 0), control1: at(97.34, 3.96), control2: at(87.48, 0))
        p.addLine(to: at(20.27, 0))
        p.addLine(to: at(0, 266.04))
        p.addLine(to: at(43.03, 266.04))
        p.addCurve(to: at(82.73, 230.44), control1: at(63.41, 266.04), control2: at(80.52, 250.7))
        p.addLine(to: at(95.95, 109.45))
        p.addLine(to: at(59.13, 59.49))
        p.addLine(to: at(151.36, 140.36))
        p.addCurve(to: at(127.91, 182.36), control1: at(137.29, 149.05), control2: at(127.91, 164.61))
        p.addCurve(to: at(177.25, 231.7), control1: at(127.91, 209.61), control2: at(150, 231.7))
        p.addCurve(to: at(226.59, 182.36), control1: at(204.5, 231.7), control2: at(226.59, 209.61))
        p.addCurve(to: at(203.27, 140.44), control1: at(226.59, 164.66), control2: at(217.27, 149.14))
        p.addLine(to: at(295.64, 59.33))
        p.addLine(to: at(258.65, 109.52))
        p.addLine(to: at(272.01, 230.49))
        p.addCurve(to: at(311.7, 266.04), control1: at(274.24, 250.72), control2: at(291.34, 266.04))
        p.addLine(to: at(354.77, 266.04))
        p.closeSubpath()
        return p
    }
}

struct Ring<Inside: View>: View {
    let share: Double, width: CGFloat, fill: Color, track: Color
    @ViewBuilder let inside: Inside

    var body: some View {
        ZStack {
            Circle().stroke(track, lineWidth: width)
            // the round ends count as part of the share (ringArc in index.html draws the app's rings the same way)
            if share > 0 {
                GeometryReader { g in
                    let cap = width / max(1, .pi * min(g.size.width, g.size.height)), full = share >= 0.995, part = CGFloat(share)
                    Circle().trim(from: full ? 0 : cap / 2, to: full ? 1 : cap / 2 + max(0.0001, min(part, 1 - 1.1 * cap) - cap))
                        .stroke(fill, style: StrokeStyle(lineWidth: width, lineCap: .round)).rotationEffect(.degrees(-90)).widgetAccentable()
                }
            }
            inside.padding(.horizontal, width + 1)
        }
        .padding(width / 2)
    }
}

// MARK: - The four sizes

struct MilesetWidgetView: View {
    let entry: DayEntry
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var scheme
    @Environment(\.widgetRenderingMode) private var mode

    private var c: Palette { mode == .fullColor ? (scheme == .dark ? .dark : .light) : .plain }
    private var foodLabel: String { (entry.day?.left ?? 0) < 0 ? "calories over" : "calories left" }

    var body: some View {
        switch family {
        case .accessoryRectangular: rectangle.containerBackground(.clear, for: .widget).widgetURL(URL(string: "mileset://today"))
        case .accessoryCircular: circle.containerBackground(.clear, for: .widget).widgetURL(URL(string: entry.day?.cal == nil ? "mileset://today" : "mileset://food"))
        case .systemMedium: medium.padding(16).containerBackground(c.card, for: .widget).widgetURL(URL(string: "mileset://today"))
        default: small.padding(16).containerBackground(c.card, for: .widget).widgetURL(URL(string: "mileset://today"))
        }
    }

    private func topLine(_ day: WidgetDay, time: Bool) -> some View {
        Text(time && day.time != nil ? day.top + ", " + (day.time ?? "") : day.top)
            .font(.system(size: 13, weight: .semibold)).lineLimit(1)
            .foregroundStyle(day.k == "work" ? c.accent : c.ink).widgetAccentable(day.k == "work")
    }
    private var mark: some View { Mark().fill(c.accent).frame(width: 18, height: 14).widgetAccentable().accessibilityHidden(true) }
    private func muted(_ s: String) -> some View { Text(s).font(.system(size: 13)).foregroundStyle(c.muted).lineLimit(1).minimumScaleFactor(0.85) }

    private var message: some View {
        VStack(alignment: .leading, spacing: 0) {
            mark
            Spacer(minLength: 8)
            Text(entry.message).font(.system(size: 15, weight: .semibold)).foregroundStyle(c.ink).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    @ViewBuilder private var small: some View {
        if let day = entry.day {
            VStack(alignment: .leading, spacing: 0) {
                HStack(alignment: .top) { topLine(day, time: false); Spacer(minLength: 4); mark }
                Spacer(minLength: 0)
                Text(day.name).font(.system(size: 17, weight: .semibold)).foregroundStyle(c.ink).lineLimit(day.cal == nil ? 2 : 1).minimumScaleFactor(0.75)
                if let line = day.line, !line.isEmpty { muted(line) }
                if let left = day.left {
                    Rectangle().fill(c.rule).frame(height: 1).padding(.vertical, 7)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(grouped(abs(left))).font(number(22)).foregroundStyle(c.ink).lineLimit(1).privacySensitive()
                        muted(foodLabel)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        } else { message }
    }

    @ViewBuilder private var medium: some View {
        if let day = entry.day {
            HStack(spacing: 16) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top) { topLine(day, time: true); Spacer(minLength: 0); if day.cal == nil { mark } }
                    Spacer(minLength: 0)
                    if let big = day.big, let unit = day.unit {
                        HStack(alignment: .firstTextBaseline, spacing: 4) { Text(big).font(number(34)); Text(unit).font(number(19)) }
                            .foregroundStyle(c.ink).lineLimit(1).minimumScaleFactor(0.7).padding(.bottom, 2).accessibilityElement(children: .combine)
                        Text(day.name).font(.system(size: 15, weight: .semibold)).foregroundStyle(c.ink).lineLimit(1).minimumScaleFactor(0.8)
                        if let sub = day.sub, !sub.isEmpty { muted(sub) }
                    } else {
                        Text(day.name).font(.system(size: 20, weight: .semibold)).foregroundStyle(c.ink).lineLimit(2).minimumScaleFactor(0.8)
                        if let line = day.line, !line.isEmpty { muted(line).padding(.top, 2) }
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                if let left = day.left, let cal = day.cal {
                    Rectangle().fill(c.rule).frame(width: 1)
                    Link(destination: URL(string: "mileset://food")!) {
                        VStack(spacing: 8) {
                            Ring(share: day.eatenShare, width: 9, fill: c.ink, track: c.track) {
                                Text(grouped(abs(left))).font(number(20)).foregroundStyle(c.ink).lineLimit(1).minimumScaleFactor(0.7).privacySensitive()
                            }
                            .frame(width: 88, height: 88)
                            muted(foodLabel + (left < 0 ? "" : " of " + grouped(cal))).privacySensitive()
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        } else { message }
    }

    @ViewBuilder private var rectangle: some View {
        VStack(alignment: .leading, spacing: 1) {
            if let day = entry.day {
                HStack(spacing: 4) {
                    if day.k == "done" { Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)).accessibilityLabel("Done") }
                    Text(day.name).font(.system(size: 16, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                }
                .widgetAccentable()
                if let line = day.full ?? day.line, !line.isEmpty { Text(line).font(.system(size: 14)).foregroundStyle(c.muted).lineLimit(1).minimumScaleFactor(0.8) }
                if let after = day.after, !after.isEmpty { Text(after).font(.system(size: 14)).foregroundStyle(c.muted).lineLimit(1) }
            } else {
                Text("Mileset").font(.system(size: 16, weight: .semibold)).widgetAccentable()
                Text(entry.message).font(.system(size: 13)).foregroundStyle(c.muted).lineLimit(2).minimumScaleFactor(0.85)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    @ViewBuilder private var circle: some View {
        if let day = entry.day, let left = day.left {
            Ring(share: day.eatenShare, width: 6, fill: c.ink, track: c.track) {
                VStack(spacing: -1) {
                    Text(grouped(abs(left))).font(number(17)).lineLimit(1).minimumScaleFactor(0.65).privacySensitive()
                    Text(left < 0 ? "cal over" : "cal left").font(.system(size: 11, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(grouped(abs(left)) + " " + foodLabel)
        } else {
            ZStack { AccessoryWidgetBackground(); Mark().fill(c.ink).frame(width: 32, height: 24).widgetAccentable() }.accessibilityLabel("Open Mileset")
        }
    }
}

@main
struct MilesetWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MilesetToday", provider: DayProvider()) { MilesetWidgetView(entry: $0) }
            .configurationDisplayName("Today")
            .description("Your workout and the calories you have left.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular])
            .contentMarginsDisabled()
    }
}
