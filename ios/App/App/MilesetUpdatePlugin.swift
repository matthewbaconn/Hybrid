import Capacitor
import SwiftUI
import UIKit

// The pop-up after an app update (Boss, Jan 1, 2027: "an actual pop up that's smooth and looks iOS"): one picture at a time in the middle
// of the screen, the smaller things one tap in. Apple has no ready-made pop-up with pictures, so the card is ours and everything in it is
// Apple's: blur, buttons, text styles, symbols, springs and haptics. The page decides when it shows and what it says (updatePop in
// index.html, words in NEWS_UP); this draws it over the web view and answers once, when it has closed: {go: n} if a smaller update was tapped.
@objc(MilesetUpdatePlugin)
public class MilesetUpdatePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "MilesetUpdatePlugin"
    public let jsName = "MilesetUpdate"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hide", returnType: CAPPluginReturnPromise)
    ]
    private var model: UpdateModel?

    @objc func show(_ call: CAPPluginCall) {
        let big: [UpdateBig] = (call.getArray("big") ?? []).compactMap { item in
            guard let o = item as? JSObject, let title = o["title"] as? String, let line = o["line"] as? String, let pic = o["pic"] as? String,
                  let image = Self.picture(pic) else { return nil }
            return UpdateBig(title: title, line: line, image: image)
        }
        let small: [UpdateSmall] = (call.getArray("small") ?? []).compactMap { item in
            guard let o = item as? JSObject, let title = o["title"] as? String, let line = o["line"] as? String else { return nil }
            return UpdateSmall(title: title, line: line, symbol: o["symbol"] as? String ?? "sparkles", go: o["go"] as? Bool ?? false, pro: o["pro"] as? Bool ?? false)
        }
        DispatchQueue.main.async {
            // a picture that didn't load, or something of Apple's already on screen: the page draws its own, or waits for the next open
            guard !big.isEmpty, big.count == (call.getArray("big") ?? []).count, self.model == nil,
                  let page = self.bridge?.viewController, page.view.window != nil, page.presentedViewController == nil else { call.reject("can't show"); return }
            let model = UpdateModel(big: big, small: small)
            let host = UIHostingController(rootView: UpdatePopUp(model: model))
            host.view.backgroundColor = .clear
            host.modalPresentationStyle = .overFullScreen
            host.overrideUserInterfaceStyle = page.traitCollection.userInterfaceStyle
            model.closed = { [weak self, weak host] go in
                self?.model = nil
                let answer = { call.resolve(go.map { ["go": $0] } ?? [:]) }
                if let host = host, host.presentingViewController != nil { host.dismiss(animated: false, completion: answer) } else { answer() }
            }
            self.model = model
            page.present(host, animated: false) { model.open() }
            // Apple never put it on screen: give the turn back, and the page draws its own
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self, weak host] in
                guard !model.opened, model.closed != nil else { return }
                model.closed = nil; self?.model = nil; host?.dismiss(animated: false); call.reject("not shown")
            }
        }
    }

    @objc func hide(_ call: CAPPluginCall) {
        DispatchQueue.main.async { self.model?.close(); call.resolve() }
    }

    // Only the pop-up's own pictures, from the page inside the app
    private static func picture(_ path: String) -> UIImage? {
        guard path.range(of: "^brand/up-[a-z0-9-]+\\.webp$", options: .regularExpression) != nil,
              let file = Bundle.main.resourceURL?.appendingPathComponent("public/" + path) else { return nil }
        return UIImage(contentsOfFile: file.path)
    }
}

struct UpdateBig { let title: String, line: String, image: UIImage }
struct UpdateSmall { let title: String, line: String, symbol: String, go: Bool, pro: Bool }

final class UpdateModel: ObservableObject {
    let big: [UpdateBig], small: [UpdateSmall]
    @Published var up = false
    @Published var page = 0
    @Published var inner = false
    @Published var forward = true
    private(set) var opened = false
    var closed: ((Int?) -> Void)?

    init(big: [UpdateBig], small: [UpdateSmall]) { self.big = big; self.small = small }

    private var still: Bool { UIAccessibility.isReduceMotionEnabled }
    private var turn: Animation { still ? .easeInOut(duration: 0.2) : .spring(response: 0.4, dampingFraction: 0.92) }

    func open() {
        guard !opened, closed != nil else { return }
        opened = true
        UIImpactFeedbackGenerator(style: .soft).impactOccurred()
        withAnimation(still ? .easeOut(duration: 0.2) : .spring(response: 0.44, dampingFraction: 0.76)) { up = true }
    }
    func turnTo(_ n: Int) {
        guard big.indices.contains(n), n != page else { return }
        UISelectionFeedbackGenerator().selectionChanged()
        forward = n > page
        withAnimation(turn) { page = n }
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }
    func next() { if page + 1 < big.count { turnTo(page + 1) } else { close() } }
    func showSmall(_ on: Bool) {
        UISelectionFeedbackGenerator().selectionChanged()
        withAnimation(turn) { inner = on }
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }
    func close(go: Int? = nil) {
        guard let done = closed else { return }
        closed = nil
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        withAnimation(.easeIn(duration: 0.2)) { up = false }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.22) { done(go) }
    }
}

private extension Color {
    static func look(_ light: (Double, Double, Double), _ dark: (Double, Double, Double)) -> Color {
        Color(UIColor { t in
            let c = t.userInterfaceStyle == .dark ? dark : light
            return UIColor(red: c.0 / 255, green: c.1 / 255, blue: c.2 / 255, alpha: 1)
        })
    }
    static let popRed = look((168, 31, 35), (168, 31, 35))      // --accent
    static let popLink = look((168, 31, 35), (240, 78, 83))     // --accent-2
    static let popSub = look((94, 89, 82), (185, 179, 170))      // --muted: Apple's own grey is too faint on white
    static let popCard = look((255, 255, 255), (37, 37, 40))    // clear of the dimmed page behind it
    static let popPage = look((246, 242, 235), (9, 10, 13))     // --bg, the pictures' own background
}

struct UpdatePopUp: View {
    @ObservedObject var model: UpdateModel
    @Environment(\.colorScheme) private var look
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.dynamicTypeSize) private var size
    @State private var listHeight: CGFloat = 0

    var body: some View {
        ZStack {
            Color.clear
            if model.up {
                ZStack { Rectangle().fill(.ultraThinMaterial); Color.black.opacity(look == .dark ? 0.55 : 0.16) }
                    .ignoresSafeArea()
                    .transition(.opacity)
                    .onTapGesture { model.close() }
                    .accessibilityHidden(true)
                card
                    .padding(.horizontal, 22).padding(.vertical, 12)
                    .transition(still ? .opacity : .asymmetric(insertion: .scale(scale: 0.82).combined(with: .opacity), removal: .scale(scale: 0.92).combined(with: .opacity)))
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .dynamicTypeSize(...DynamicTypeSize.accessibility2)
    }

    private var card: some View {
        let shape = RoundedRectangle(cornerRadius: 38, style: .continuous)
        return ZStack {
            if model.inner { smaller.transition(slide(.trailing)) } else { main.transition(slide(.leading)) }
        }
        .frame(maxWidth: 380)
        // measured before it's asked for, so the card grows straight to the list's height
        .background(alignment: .top) { rows.fixedSize(horizontal: false, vertical: true).background(GeometryReader { g in Color.clear.preference(key: ListHeight.self, value: g.size.height) }).hidden() }
        .onPreferenceChange(ListHeight.self) { listHeight = $0 }
        .background(Color.popCard)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color.white.opacity(look == .dark ? 0.1 : 0), lineWidth: 0.5))
        .shadow(color: .black.opacity(0.22), radius: 34, y: 14)
        .accessibilityElement(children: .contain)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { model.close() }
    }

    private func slide(_ edge: Edge) -> AnyTransition { still ? .opacity : .move(edge: edge).combined(with: .opacity) }

    private var main: some View {
        VStack(spacing: 0) {
            bar("What’s New", back: false)
            ZStack {
                ForEach(model.big.indices, id: \.self) { i in
                    if i == model.page {
                        page(model.big[i], i).transition(still ? .opacity : .asymmetric(
                            insertion: .move(edge: model.forward ? .trailing : .leading).combined(with: .opacity),
                            removal: .move(edge: model.forward ? .leading : .trailing).combined(with: .opacity)))
                    }
                }
            }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 24).onEnded { g in
                guard abs(g.translation.width) > abs(g.translation.height), abs(g.predictedEndTranslation.width) > 60 else { return }
                model.turnTo(model.page + (g.translation.width < 0 ? 1 : -1))
            })
            if model.big.count > 1 {
                HStack(spacing: 8) {
                    ForEach(model.big.indices, id: \.self) { i in Circle().fill(i == model.page ? AnyShapeStyle(.primary) : AnyShapeStyle(.quaternary)).frame(width: 7, height: 7) }
                }
                .padding(.top, 16).accessibilityHidden(true)
            }
            if model.small.isEmpty { Color.clear.frame(height: 16) } else {
                Button { model.showSmall(true) } label: {
                    HStack(spacing: 5) {
                        Text(model.small.count == 1 ? "1 smaller update" : "\(model.small.count) smaller updates")
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold))
                    }
                    .font(.subheadline).foregroundColor(.popLink).frame(minHeight: 44).contentShape(Rectangle())
                }
                .buttonStyle(.plain).padding(.top, size.isAccessibilitySize ? 8 : 4).padding(.bottom, size.isAccessibilitySize ? 8 : 0)
            }
            big(model.page + 1 < model.big.count ? "Next" : "Done") { model.next() }.padding(.horizontal, 20).padding(.bottom, 20)
        }
    }

    // The top of every page: its name, the way back from the smaller ones, and Apple's X, which closes it for good like Done
    private func bar(_ title: String, back: Bool) -> some View {
        ZStack {
            Text(title).font(.headline).lineLimit(1).minimumScaleFactor(0.6).padding(.horizontal, 48).accessibilityAddTraits(.isHeader)
            HStack {
                if back { round("chevron.left", "Back") { model.showSmall(false) } }
                Spacer()
                round("xmark", "Close") { model.close() }
            }
        }
        .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 6)
    }
    private func round(_ symbol: String, _ name: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) { Image(systemName: symbol).font(.system(size: 16, weight: .semibold)).frame(width: 22, height: 26) }
            .modifier(RoundButton()).tint(.primary).accessibilityLabel(name)
    }

    private func page(_ x: UpdateBig, _ i: Int) -> some View {
        VStack(spacing: 4) {
            Image(uiImage: x.image).resizable().aspectRatio(contentMode: .fit).frame(maxWidth: .infinity)
                .background(Color.popPage).clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .padding(.bottom, 12).accessibilityHidden(true)
            Text(x.title).font(.title3.bold()).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Text(x.line).font(.subheadline).foregroundColor(.popSub).fixedSize(horizontal: false, vertical: true)
        }
        .multilineTextAlignment(.center).padding(.horizontal, 16).padding(.top, 4)
        .accessibilityElement(children: .combine)
        .accessibilityValue(model.big.count > 1 ? "\(i + 1) of \(model.big.count)" : "")
    }

    private var smaller: some View {
        VStack(spacing: 0) {
            bar("Smaller Updates", back: true)
            ScrollView { rows }.frame(maxHeight: listHeight > 0 ? listHeight : nil)
            big("Done") { model.close() }.padding(.horizontal, 20).padding(.top, 12).padding(.bottom, 20)
        }
    }

    private var rows: some View {
        VStack(spacing: 0) {
            ForEach(model.small.indices, id: \.self) { i in
                if i > 0 { Divider().padding(.leading, 66).padding(.trailing, 24) }
                if model.small[i].go { Button { model.close(go: i) } label: { row(model.small[i]) }.buttonStyle(.plain) } else { row(model.small[i]) }
            }
        }
    }

    private func row(_ x: UpdateSmall) -> some View {
        HStack(spacing: 14) {
            Image(systemName: UIImage(systemName: x.symbol) == nil ? "sparkles" : x.symbol).font(.system(size: 20)).frame(width: 28).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) { Text(x.title).font(.body.weight(.medium)); if x.pro { Text("Pro").font(.caption.weight(.semibold)).foregroundColor(.popLink) } }
                Text(x.line).font(.subheadline).foregroundColor(.popSub)
            }
            .multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            if x.go { Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true) }
        }
        .padding(.horizontal, 24).padding(.vertical, 13).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }

    private func big(_ title: String, _ act: @escaping () -> Void) -> some View {
        Button(action: act) { Text(title).font(.headline).foregroundColor(.white).frame(maxWidth: .infinity).padding(.vertical, 4) }.modifier(BigButton())
    }
}

private struct ListHeight: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

// Apple's own buttons: glass from iOS 26, the filled and grey ones before it. Older Xcodes don't know glass.
private struct BigButton: ViewModifier {
    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { content.buttonStyle(.glassProminent).buttonBorderShape(.capsule).controlSize(.large).tint(.popRed) } else { older(content) }
        #else
        older(content)
        #endif
    }
    private func older(_ c: Content) -> some View { c.buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large).tint(.popRed) }
}
private struct RoundButton: ViewModifier {
    func body(content: Content) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) { content.buttonStyle(.glass).buttonBorderShape(.circle) } else { older(content) }
        #else
        older(content)
        #endif
    }
    private func older(_ c: Content) -> some View { c.buttonStyle(.bordered).buttonBorderShape(.capsule) }
}
