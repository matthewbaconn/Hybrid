// THROWAWAY: drawings of the pop-up after an app update, on Apple's own sheet. Never part of the app.
import SwiftUI
import UIKit

let env = ProcessInfo.processInfo.environment
let mode = env["MODE"] ?? "A", page = Int(env["PAGE"] ?? "0") ?? 0, small = env["SMALL"] == "1", clip = env["CLIP"] == "1"
func art(_ n: String, _ s: ColorScheme) -> Image { Image(uiImage: UIImage(named: "\(n)-\(s == .dark ? "dark" : "light").png") ?? UIImage()) }
let red = Color(red: 168/255, green: 31/255, blue: 35/255)
let link = Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 240/255, green: 78/255, blue: 83/255, alpha: 1) : UIColor(red: 168/255, green: 31/255, blue: 35/255, alpha: 1) })

struct Item: Identifiable { let id = UUID(); let icon: String, title: String, line: String, pic: String }
let big = [Item(icon: "bubble.left.and.text.bubble.right", title: "Ask your coach to change it", line: "Move a workout, log a run or a meal.", pic: "b-coach"),
           Item(icon: "calendar", title: "Change your plan in one place", line: "Pick your run, strength and rest days.", pic: "b-plan"),
           Item(icon: "timer", title: "A fasting timer", line: "Pick 12, 14 or 16 hours.", pic: "b-fast")]
let little = [Item(icon: "figure.outdoor.cycle", title: "Rides, swims and classes every week", line: "Tell your coach the days.", pic: ""),
              Item(icon: "flag.checkered", title: "What’s next after your plan", line: "Keep going, ease off or switch goal.", pic: ""),
              Item(icon: "figure.pool.swim", title: "Add a triathlon before your race", line: "The days around it stay easy.", pic: "")]

@main struct PopMock: App { init() { UIPageControl.appearance().currentPageIndicatorTintColor = .label; UIPageControl.appearance().pageIndicatorTintColor = .tertiaryLabel }
  var body: some Scene { WindowGroup { Home() } } }

struct Home: View {
  @Environment(\.colorScheme) var cs
  @State var up = false
  @State var path: [String] = []
  @State var tab = 0
  var body: some View {
    GeometryReader { _ in art("bg", cs).resizable().scaledToFill() }.ignoresSafeArea()
      .sheet(isPresented: $up) { Sheet(path: $path, tab: $tab, up: $up) }
      .task {
        tab = page
        guard clip else { try? await Task.sleep(for: .seconds(1)); if small { path = ["small"] }; up = true; return }
        try? await Task.sleep(for: .seconds(4))
        // everything runs 8 times slower here and the recording is sped up 8 times, so a slow build machine still shows each frame
        for s in UIApplication.shared.connectedScenes { (s as? UIWindowScene)?.windows.forEach { $0.layer.speed = 0.125 } }
        up = true; try? await Task.sleep(for: .seconds(15))
        if mode == "B" { for i in 1...2 { withAnimation { tab = i }; try? await Task.sleep(for: .seconds(13)) } }
        path = ["small"]; try? await Task.sleep(for: .seconds(15))
        path = []; try? await Task.sleep(for: .seconds(9))
        up = false; try? await Task.sleep(for: .seconds(10))
        print("CLIPDONE"); exit(0)
      }
  }
}

struct Big: ViewModifier {   // Apple's own prominent button, in Mileset red
  func body(content: Content) -> some View {
    if #available(iOS 26.0, *) { content.buttonStyle(.glassProminent).buttonBorderShape(.capsule).controlSize(.large).tint(red) }
    else { content.buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large).tint(red) }
  }
}

struct Sheet: View {
  @Environment(\.colorScheme) var cs
  @Binding var path: [String]; @Binding var tab: Int; @Binding var up: Bool
  var body: some View {
    NavigationStack(path: $path) {
      Group { if mode == "A" { a } else if mode == "B" { b } else { c } }
        .toolbar(.hidden, for: .navigationBar)
        .navigationDestination(for: String.self) { _ in Small() }
    }
    .tint(link)
    .presentationDetents(mode == "C" ? [.height(650), .large] : [.large])
    .presentationDragIndicator(.visible)
    .presentationBackground(mode == "C" ? Color(uiColor: .systemBackground.resolvedColor(with: UITraitCollection(traitsFrom: [UITraitCollection(userInterfaceStyle: cs == .dark ? .dark : .light), UITraitCollection(userInterfaceLevel: .elevated)]))) : Color(uiColor: .systemBackground))
  }
  func go(_ t: String, _ f: @escaping () -> Void) -> some View {
    Button(action: f) { Text(t).font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 6) }.modifier(Big())
  }
  var more: some View {
    NavigationLink(value: "small") { HStack(spacing: 5) { Text("3 smaller updates"); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)) }.font(.body).foregroundStyle(link).frame(minHeight: 44) }
  }
  var a: some View {   // Apple's What's New page
    ScrollView {
      VStack(spacing: 44) {
        Text("What’s New\nin Mileset").font(.largeTitle.bold()).multilineTextAlignment(.center).padding(.top, 76)
        VStack(alignment: .leading, spacing: 36) {
          ForEach(big) { x in
            HStack(spacing: 18) {
              Image(systemName: x.icon).font(.system(size: 34)).foregroundStyle(link).frame(width: 44)
              VStack(alignment: .leading, spacing: 2) { Text(x.title).font(.headline); Text(x.line).font(.subheadline).foregroundStyle(.secondary) }
              Spacer(minLength: 0)
            }
          }
        }.padding(.horizontal, 30)
      }
    }
    .safeAreaInset(edge: .bottom) { VStack(spacing: 8) { more; go("Continue") { up = false } }.padding(.horizontal, 24).padding(.bottom, 8) }
  }
  var b: some View {   // one picture at a time
    VStack(spacing: 0) {
      TabView(selection: $tab) {
        ForEach(Array(big.enumerated()), id: \.offset) { i, x in
          VStack(spacing: 8) {
            Text(x.title).font(.title.bold()).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            Text(x.line).font(.body).foregroundStyle(.secondary).multilineTextAlignment(.center)
            art(x.pic, cs).resizable().scaledToFit().clipShape(.rect(cornerRadius: 24, style: .continuous))
              .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(.separator, lineWidth: 0.5)).padding(.top, 14)
            Spacer(minLength: 0)
          }.padding(.horizontal, 24).padding(.top, 44).tag(i)
        }
      }.tabViewStyle(.page(indexDisplayMode: .always)).indexViewStyle(.page(backgroundDisplayMode: .always))
      VStack(spacing: 4) { more; go(tab == 2 ? "Done" : "Next") { if tab == 2 { up = false } else { withAnimation { tab += 1 } } } }.padding(.horizontal, 24).padding(.bottom, 8)
    }
  }
  var c: some View {   // a card over Today: one picture, two rows, the rest behind one row
    VStack(alignment: .leading, spacing: 0) {
      art("c-coach", cs).resizable().scaledToFit().clipShape(.rect(cornerRadius: 22, style: .continuous)).padding(.horizontal, 16).padding(.top, 26)
      VStack(alignment: .leading, spacing: 4) { Text(big[0].title).font(.title2.bold()); Text(big[0].line).font(.subheadline).foregroundStyle(.secondary) }.padding(.horizontal, 24).padding(.top, 18).padding(.bottom, 12)
      VStack(spacing: 0) {
        ForEach(big.dropFirst()) { x in row(x.icon, x.icon == "calendar" ? "Change my plan" : x.title, .primary); Divider().padding(.leading, 62) }
        NavigationLink(value: "small") { rowIn("ellipsis", "3 smaller updates", .secondary) }.buttonStyle(.plain)
      }
      Spacer(minLength: 8)
      go("Got It") { up = false }.padding(.horizontal, 20).padding(.bottom, 4)
    }
  }
  func row(_ i: String, _ t: String, _ s: HierarchicalShapeStyle) -> some View { Button { up = false } label: { rowIn(i, t, s) }.buttonStyle(.plain) }
  func rowIn(_ i: String, _ t: String, _ s: HierarchicalShapeStyle) -> some View {
    HStack(spacing: 14) { Image(systemName: i).font(.system(size: 20)).frame(width: 24); Text(t).font(.body); Spacer(); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }
      .foregroundStyle(s).padding(.horizontal, 24).frame(minHeight: 50).contentShape(.rect)
  }
}

struct Small: View {
  var body: some View {
    List {
      Section { ForEach(little) { x in
        NavigationLink(value: "x") { HStack(spacing: 14) {
          Image(systemName: x.icon).font(.system(size: 20)).frame(width: 28)
          VStack(alignment: .leading, spacing: 2) { Text(x.title).font(.body.weight(.medium)); Text(x.line).font(.subheadline).foregroundStyle(.secondary) }
        }.padding(.vertical, 4) }
      } }
      Section { NavigationLink("Earlier updates", value: "y") }
    }
    .navigationTitle("Smaller Updates").navigationBarTitleDisplayMode(.inline)
  }
}
