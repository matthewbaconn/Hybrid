# Build 11+: Native iOS Tab Bar Options (Step 1 Previews)

## For Matthew
This preview shows three native iOS tab bar styles for the iPhone app in Dark and Light mode, using Mileset red and the Mileset mark with no app code changed yet. You will see side-by-side iPhone simulator comparisons (`compare-dark.png` and `compare-light.png`) plus individual Today and Food screens with a sample `1` badge on Activities; once you pick **A**, **B**, or **C**, we will build that native tab bar, native push/pop slide transitions with swipe back, and the Food page bottom pull fix in Step 2. To undo it, close or delete this draft PR since no app or iOS files were modified.

---

## Pick A, B, or C

### Side-by-Side Comparison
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

## Step 2 Scope (After You Pick)
1. **Native iOS Tab Bar:** Real native Swift `UITabBar` / `UITabBarController` (or Capacitor native tab bridge) integrated into `MilesetViewController.swift`, matching your chosen style (A, B, or C), with SF Symbols, system blur/glass, haptic feedback on tap (`UISelectionFeedbackGenerator`), and native `badgeValue` support.
2. **Native Push/Pop Transitions + Interactive Swipe Back:** Native-style horizontal slide push/pop transitions across secondary screens with smooth 1:1 interactive edge swipe back.
3. **Food Page Bottom Pull Fix:** Guard touch-drag / slow bounce pulls at the bottom of the Food page so releasing a scroll/pull over the **Plan ahead → Meal prep** card does not trigger a false tap.

## Regenerate Previews
```bash
node previews/b11-native-tabbar/generate.mjs
```
(Uses Playwright WebKit at `393×852 @2x`, mocked test member only, zero live API calls, zero app edits.)
