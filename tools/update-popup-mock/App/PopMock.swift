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
let little = [Item(icon: "figure.outdoor.cycle", title: "Weekly rides, swims and classes", line: "Tell your coach the days.", pic: ""),
              Item(icon: "flag.checkered", title: "What’s next after your plan", line: "Keep going, ease off or switch goal.", pic: ""),
              Item(icon: "figure.pool.swim", title: "Add a triathlon before your race", line: "The days around it stay easy.", pic: "")]

@main struct PopMock: App { init() { UIPageControl.appearance().currentPageIndicatorTintColor = .label; UIPageControl.appearance().pageIndicatorTintColor = .tertiaryLabel }
  var body: some Scene { WindowGroup { Home() } } }


let sp = clip ? 0.125 : 1.0   // clips run 8 times slower and are sped up afterwards, so a slow build machine still shows each frame
let pop = Animation.spring(duration: 0.44, bounce: 0.24).speed(sp), turn = Animation.spring(duration: 0.4, bounce: 0.08).speed(sp), shut = Animation.easeIn(duration: 0.2).speed(sp)

struct Home: View {
  @Environment(\.colorScheme) var cs
  @State var up = false
  @State var inner = small
  @State var tab = page
  var body: some View {
    ZStack {
      GeometryReader { _ in art("bg", cs).resizable().scaledToFill() }.ignoresSafeArea()
      if up {
        ZStack { Rectangle().fill(.ultraThinMaterial); Color.black.opacity(cs == .dark ? 0.35 : 0.16) }.ignoresSafeArea().transition(.opacity).onTapGesture { close() }
        Card(inner: $inner, tab: $tab, close: close).padding(.horizontal, 22)
          .transition(.asymmetric(insertion: .scale(scale: 0.82).combined(with: .opacity), removal: .scale(scale: 0.92).combined(with: .opacity)))
      }
    }
    .task {
      try? await Task.sleep(for: .seconds(clip ? 4 : 1))
      withAnimation(pop) { up = true }   // the real one also gives a light haptic here
      guard clip else { return }
      try? await Task.sleep(for: .seconds(13))
      if mode == "B" { for i in 1...2 { withAnimation(turn) { tab = i }; try? await Task.sleep(for: .seconds(11)) } }
      withAnimation(turn) { inner = true }; try? await Task.sleep(for: .seconds(13))
      withAnimation(turn) { inner = false }; try? await Task.sleep(for: .seconds(9))
      close(); try? await Task.sleep(for: .seconds(8)); exit(0)
    }
  }
  func close() { withAnimation(shut) { up = false } }
}

struct Big: ViewModifier {   // Apple's own prominent button, in Mileset red
  func body(content: Content) -> some View {
    if #available(iOS 26.0, *) { content.buttonStyle(.glassProminent).buttonBorderShape(.capsule).controlSize(.large).tint(red) }
    else { content.buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large).tint(red) }
  }
}
struct Round: ViewModifier {
  func body(content: Content) -> some View { if #available(iOS 26.0, *) { content.buttonStyle(.glass).buttonBorderShape(.circle) } else { content.buttonStyle(.bordered).buttonBorderShape(.circle) } }
}

struct Card: View {
  @Environment(\.colorScheme) var cs
  @Binding var inner: Bool; @Binding var tab: Int; let close: () -> Void
  var body: some View {
    ZStack {
      if inner { smaller.transition(.move(edge: .trailing).combined(with: .opacity)) }
      else { ViewThatFits(in: .vertical) { main; ScrollView { main } }.transition(.move(edge: .leading).combined(with: .opacity)) }
    }
    .frame(maxWidth: 380)
    .background(Color(uiColor: cs == .dark ? .secondarySystemBackground : .systemBackground))
    .clipShape(.rect(cornerRadius: 38, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 38, style: .continuous).strokeBorder(.white.opacity(cs == .dark ? 0.1 : 0), lineWidth: 0.5))
    .shadow(color: .black.opacity(0.22), radius: 34, y: 14)
  }
  @ViewBuilder var main: some View { if mode == "A" { a } else if mode == "B" { b } else { c } }
  func go(_ t: String, _ f: @escaping () -> Void) -> some View {
    Button(action: f) { Text(t).font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 4) }.modifier(Big())
  }
  var more: some View {
    Button { withAnimation(turn) { inner = true } } label: { HStack(spacing: 5) { Text("3 smaller updates"); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)) }.font(.subheadline).foregroundStyle(link).frame(minHeight: 44) }.buttonStyle(.plain)
  }
  var a: some View {   // three short rows
    VStack(spacing: 0) {
      Text("What’s New\nin Mileset").font(.title.bold()).multilineTextAlignment(.center).padding(.top, 34).padding(.bottom, 28)
      VStack(alignment: .leading, spacing: 24) {
        ForEach(big) { x in HStack(spacing: 16) {
          Image(systemName: x.icon).font(.system(size: 28)).foregroundStyle(link).frame(width: 40)
          VStack(alignment: .leading, spacing: 2) { Text(x.title).font(.headline); Text(x.line).font(.subheadline).foregroundStyle(.secondary) }.fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 0)
        } }
      }.padding(.horizontal, 24).padding(.bottom, 18)
      more
      go("Continue", close).padding(.horizontal, 20).padding(.top, 4).padding(.bottom, 20)
    }
  }
  var b: some View {   // one picture at a time
    VStack(spacing: 0) {
      ZStack { ForEach(Array(big.enumerated()), id: \.offset) { i, x in if i == tab {
        VStack(spacing: 4) {
          pic(x.pic).padding(.bottom, 16)
          Text(i == 1 ? "Change my plan" : x.title).font(.title3.bold()).multilineTextAlignment(.center)
          Text(x.line).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
        }.transition(.asymmetric(insertion: .move(edge: .trailing).combined(with: .opacity), removal: .move(edge: .leading).combined(with: .opacity)))
      } } }.padding(.horizontal, 16).padding(.top, 16)
      HStack(spacing: 8) { ForEach(0..<3) { i in Circle().fill(i == tab ? AnyShapeStyle(.primary) : AnyShapeStyle(.quaternary)).frame(width: 7, height: 7) } }.padding(.top, 16).padding(.bottom, 2)
      more
      go(tab == 2 ? "Done" : "Next") { if tab == 2 { close() } else { withAnimation(turn) { tab += 1 } } }.padding(.horizontal, 20).padding(.bottom, 20)
    }
  }
  func pic(_ n: String) -> some View {
    Color.clear.aspectRatio(786.0/800.0, contentMode: .fit).overlay(alignment: .top) { art(n, cs).resizable().scaledToFill() }.clipShape(.rect(cornerRadius: 24, style: .continuous))
  }
  var c: some View {   // the biggest thing with its picture, then two rows
    VStack(alignment: .leading, spacing: 0) {
      art("c-coach", cs).resizable().scaledToFit().clipShape(.rect(cornerRadius: 24, style: .continuous)).padding(16)
      VStack(alignment: .leading, spacing: 2) { Text(big[0].title).font(.title3.bold()); Text(big[0].line).font(.subheadline).foregroundStyle(.secondary) }.padding(.horizontal, 24).padding(.bottom, 10)
      ForEach(big.dropFirst()) { x in Divider().padding(.horizontal, 24); Button(action: close) { row(x.icon, x.icon == "calendar" ? "Change my plan" : x.title) }.buttonStyle(.plain) }
      Divider().padding(.horizontal, 24)
      Button { withAnimation(turn) { inner = true } } label: { row("ellipsis", "3 smaller updates").foregroundStyle(.secondary) }.buttonStyle(.plain)
      go("Got It", close).padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 20)
    }
  }
  func row(_ i: String, _ t: String) -> some View {
    HStack(spacing: 14) { Image(systemName: i).font(.system(size: 19)).frame(width: 24); Text(t).font(.body); Spacer(); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }
      .padding(.horizontal, 24).frame(minHeight: 48).contentShape(.rect)
  }
  var smaller: some View {
    VStack(spacing: 0) {
      ZStack { Text("Smaller Updates").font(.headline)
        HStack { Button { withAnimation(turn) { inner = false } } label: { Image(systemName: "chevron.left").font(.body.weight(.semibold)).frame(width: 22, height: 26) }.modifier(Round()).tint(.primary); Spacer() } }.padding(.horizontal, 16).padding(.top, 16).padding(.bottom, 10)
      ForEach(Array(little.enumerated()), id: \.offset) { i, x in
        if i > 0 { Divider().padding(.leading, 66).padding(.trailing, 24) }
        HStack(spacing: 14) { Image(systemName: x.icon).font(.system(size: 20)).frame(width: 28)
          VStack(alignment: .leading, spacing: 2) { Text(x.title).font(.body.weight(.medium)); Text(x.line).font(.subheadline).foregroundStyle(.secondary) }.fixedSize(horizontal: false, vertical: true)
          Spacer(minLength: 4); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary) }.padding(.horizontal, 24).padding(.vertical, 13)
      }
      go("Done", close).padding(.horizontal, 20).padding(.top, 14).padding(.bottom, 20)
    }
  }
}
