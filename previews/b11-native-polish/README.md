# Build 11+: Native iOS Polish Pass (iPhone App Only)

## Before / After Screenshots
Simulated at iPhone 15 Pro (`393×852 @2x`, Playwright WebKit with Dynamic Island & home-bar chrome) using mocked test member data:

1. **No text selection, long-press link previews, or grey tap highlight:** `shots/01-selection-taphighlight-before-after.png`
2. **No page-level rubber-band dragging of fixed headers & tab bar:** `shots/02-fixed-bars-rubberband-before-after.png`
3. **Notch / Dynamic Island & home-bar safe areas (scrolled sub-screens):** `shots/03-safe-areas-notch-homebar-before-after.png`
4. **Status bar style matches each screen (Light vs Dark / modal scrim):** `shots/04-status-bar-screens-before-after.png`
5. **Keyboard pushes forms up + native Done bar on numeric/text inputs:** `shots/05-keyboard-forms-donebar-before-after.png`
6. **Native iOS share sheet for sharing:** `shots/06-native-share-sheet-before-after.png`
7. **Native launch screen with real Mileset logo:** `shots/07-launch-screen-handoff-before-after.png`
8. **iPhone system font (`-apple-system` / SF Pro):** `shots/08-system-font-before-after.png`
9. **No white flash or layout jump while loading:** `shots/09-loading-no-jump-before-after.png`
10. **Light mode system font & status bar:** `shots/10-light-system-font-before-after.png`

## Runtime Gating
- **iPhone app (`html.native-ios` / `isNativeIOS`):** Enables all polish behaviors, system fonts, keyboard Done bar, per-screen `StatusBar.setStyle`, safe-area fixes, and `SplashScreen.hide` handoff.
- **Web app (`!isNativeIOS`):** Keeps its exact existing behavior, fonts (`Instrument Sans` / `Archivo`), and splash animation unchanged.
- **Build number:** Left untouched for `claude/build11-final` (`11`).

## Regenerate & Verify
```bash
node previews/b11-native-polish/generate.mjs
node tests/ios_native_polish.mjs
```
