# Build 11+: Native iOS Tab Bar Options & Web Compatibility (Step 1 Previews)

## For Matthew
This preview shows three native iOS tab bar styles for the iPhone app alongside a web screenshot proving `app.milesetapp.com` stays completely unchanged. The web app keeps its existing floating tab bar, navigation, buttons, and screens with zero changes, while the native tab bar, native transitions, and haptics are gated to activate only inside the iPhone app (`isNativeIOS` at runtime); once you pick **A**, **B**, or **C**, we will build that iPhone-only native tab bar and push/pop navigation in Step 2 while keeping build number 11. To undo it, close or delete this draft PR since no app or iOS files were modified.

---

## Web App Unchanged (`app.milesetapp.com`)
Running without the Capacitor iOS runtime (`window.Capacitor` absent), the web app keeps its exact existing `#tabbar`, sliding `.tb-lens`, web navigation, and buttons:
- **Web vs. Native iOS Options:** `shots/compare-web-vs-ios.png`
- **Web Today (Dark):** `shots/web-today-dark.png`
- **Web Today (Light):** `shots/web-today-light.png`
- **Web Food (Dark):** `shots/web-food-dark.png`

---

## Pick A, B, or C (iPhone App Only)

### Side-by-Side Comparison
- **Web vs. iPhone Options:** `shots/compare-web-vs-ios.png`
- **Dark:** `shots/compare-dark.png`
- **Light:** `shots/compare-light.png`

### Option A — Standard iOS Tab Bar (`UITabBar` with system blur)
- Edge-to-edge native iOS `UITabBar` anchored flush to the bottom edge (`49pt` tab row + `34pt` home indicator safe area) with top `0.5px` hairline and `UIBlurEffect` (`systemChromeMaterial`).
- SF Symbols icons (filled active, outline inactive) + Mileset mark on Today; active icon & label in Mileset red (`#E05258` Dark / `#A11D23` Light).
- Shots: `shots/option-a-today-dark.png`, `shots/option-a-today-light.png`, `shots/option-a-food-dark.png`

### Option B — Floating Pill Tab Bar (Mileset red active pill)
- Detached frosted glass capsule (`32px` corner radius) hovering above the home indicator (`UIBlurEffect` + subtle top rim highlight).
- Active tab highlighted by a sliding Mileset red capsule (`#C93B42` → `#800000`) with white SF Symbol icon + label.
- Shots: `shots/option-b-today-dark.png`, `shots/option-b-today-light.png`, `shots/option-b-food-dark.png`

### Option C — iOS 26 Liquid Glass Tab Bar
- Ultra-translucent floating glass capsule with crisp specular edge highlights and a luminous Mileset-red-tinted glass lens behind the active tab (`UIGlassEffect` on iOS 26+, `UIVisualEffectView` fallback on iOS 17–18).
- Active SF Symbol icon & label stay in bright Mileset red inside the raised glass lens.
- Shots: `shots/option-c-today-dark.png`, `shots/option-c-today-light.png`, `shots/option-c-food-dark.png`

---

## Runtime Gating Contract (Step 2 — After You Pick)
All native-feel upgrades turn on **only** when `isNativeIOS` is true (`window.Capacitor?.isNativePlatform?.() && window.Capacitor?.getPlatform?.() === "ios"`):

1. **Native iOS Tab Bar (`MilesetTabBar`):**
   - **iPhone app (`isNativeIOS === true`):** Native Swift `UITabBar` (matching A, B, or C) with SF Symbols, system blur/glass, `UISelectionFeedbackGenerator` haptics, and native `badgeValue`; web `#tabbar` hides only once the native bridge confirms mount (`html.native-ios.native-tabbar`).
   - **Web app (`isNativeIOS === false`):** Zero native bridge calls; `#tabbar` and `.tb-lens` stay untouched on `app.milesetapp.com`.
2. **Native Push/Pop Transitions + Interactive Swipe Back:**
   - **iPhone app (`isNativeIOS === true`):** Native horizontal slide push/pop transitions and 1:1 edge swipe-back across secondary screens.
   - **Web app (`isNativeIOS === false`):** Existing web `nav()`, `setTab()`, `go()`, `back()`, and browser history behavior remain unchanged, with no broken buttons or missing screens.
3. **Native Haptics:**
   - **iPhone app (`isNativeIOS === true`):** `Haptics.impact` / `Haptics.notification` and native `UISelectionFeedbackGenerator`.
   - **Web app (`isNativeIOS === false`):** Safe no-op / existing browser fallback without requiring Capacitor.
4. **Food Page Bottom Pull Fix:**
   - Guard touch-drag / slow bounce pulls at the bottom of the Food page so releasing over **Plan ahead → Meal prep** never triggers a false tap.
5. **Build Number:** Stays at `11` (`CURRENT_PROJECT_VERSION = 11` on `claude/build11-final`).

## Regenerate Previews & Verify Web Compatibility
```bash
node previews/b11-native-tabbar/generate.mjs
node tests/web_tabbar_compat.mjs
```
(Uses Playwright against `claude/build11-final` with mocked test member data only, zero live API calls, zero app edits.)
