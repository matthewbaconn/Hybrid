# iOS Native Quality Review: Food, Recovery, Progress, Friends, Profile, Settings, Upgrade, Help & Notifications

Audit of `Mileset` (`feature/ios-level-antigravity`) comparing visual polish to **Bevel** and motion/interaction smoothness to **Runna**, in both light and dark appearance.

> **Methodology & exclusions:** Every finding below was checked directly against today's code in `index.html` and `ios/App/App/*.swift` (in addition to inspecting the 35 reference screenshots across the `food`, `recovery`, `progress`, `friends`, and `settings` sheets). Items already listed in `review-pictures/README.md` (#1–19 and "Left as it is on purpose") are omitted unless a new defect exists inside the updated native iOS mapping or un-migrated sibling flows.

---

## Findings (Most Noticeable First)

### 1. Native `shMap` strips charts and shatters structured rows on `.qx-sh` detail sheets
- **Screen:** Food (`Next meal`, `Around your run`, `Weekly average`, `Copy a meal`), Recovery (`Sleep stages`, `Every night`, `Muscle freshness`, `How the plan adapts`), and Progress (`Time trained`) detail slide-ups (`.qx-sh`).
- **What feels off:** On native iOS, `.qx-sh` is included in `OWN_SHEET` and routed through `shMap` (`walkNeo` + `walk`) instead of `shDraw`. Because `walk` explicitly drops every `<svg>` (`if (T === "SVG" || T === "svg") return;`) and only emits leaf text nodes (`!e.children.length`), the 8-week `Time trained` SVG chart, the 7-day `Weekly average` bar chart, and the `Sleep stages` segmented bar vanish completely, while multi-part rows (`.qx-r`, `.pa-dr`, `.pa-fr`, `.fz-ar`, `.fz-cp`, `.pa-stl`) fracture into unaligned vertical `say` lines in `MilesetSheet`.
- **Suggested fix:** Exclude chart-heavy `.qx-sh` sheets (`vol`, `avg`, `stages`, `fresh`) from `OWN_SHEET` or render their graphic block via `shDraw`, and add `walkNeo` handlers for `.qx-r`, `.pa-dr`, `.fz-ar`, `.fz-cp`, and `.pa-stl` so structured rows map to proper native title/subtitle/value cells.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20797-L20969), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21616-L21638)

### 2. Calendar links (`Apple Calendar`, `Google Calendar`) vanish inside native `Notification settings`
- **Screen:** Settings → Notification settings (`set-notif`, `Notifications`).
- **What feels off:** `PG_OWN` routes `set-notif` through `pgMap` / `walkPage` into `MilesetPages`, where `calCardHtml()` renders `Apple Calendar` and `Google Calendar` as `<a class="btn block" ...>` links rather than `<button>` elements. Because `walkPage` only handles `<button class="btn:not(.primary)">` and `a.srow` / `a.scard` / `.srcl a`, descending through `.calbtns a.btn` drops their text nodes and omits both calendar actions from the native screen.
- **Suggested fix:** Handle `.calbtns a.btn` (and general `a.btn` action links) inside `walkPage` as `{kind: "tap", link: true, chev: true}` rows wired back through `refs`.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L19022), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20111-L20114), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20885-L20896), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21019)

### 3. `Apple Health` settings (`set-health`) is excluded from `PG_OWN` and falls back to a web card
- **Screen:** Settings → Devices and apps → Apple Health settings (`set-health`).
- **What feels off:** Even though `Settings`, `Devices and apps` (`set-watch`), `Coaching and training`, and account sub-pages push as native `UIKit` lists via `PG_OWN`, `set-health` is explicitly excluded by negative lookahead (`set-(?!reports$|health$)`). Tapping `Apple Health settings` exits native navigation to a web `<section class="card">` with a raw `.hstat` banner, adjacent `Sync now` + destructive `Disconnect` pill buttons, and a custom web `.tgl` switch.
- **Suggested fix:** Remove `health$` from `PG_OWN`'s exclusion pattern and map `.hstat` in `walkPage` (converting `.fbtns` and `.tgl` with existing handlers) so `set-health` pushes inside `UINavigationController` just like `set-watch`.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L19026), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L19679-L19691), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21019)

### 4. `Race fueling` uses `inputmode="numeric"` for `h:mm` (blocking `:`) and mixes two form styles
- **Screen:** Food → Race fueling (`fuelplan`).
- **What feels off:** The `Expected time` input (`#fp-time`, placeholder `1:45`) sets `inputmode="numeric"`, which brings up an iOS digits-only keypad with no colon `:` key even though `fpcalc` validates `hours:minutes` (`^(\d{1,2})(?::(\d{1,2}))?$`). Immediately below `Your race` (which uses the newer inset `.lgA-card.ios-form` style), the `Sweat test` card reverts to four older two-column `.two > label > span.unit > input` grey input boxes with units outside the box, while the whole page sits outside `PG_OWN`.
- **Suggested fix:** Replace `#fp-time` with a native duration/wheel picker (or split hours/minutes numeric fields) so it doesn't require typing `:`, and unify `Sweat test` onto the borderless `.lgA-card` row style (or route `fuelplan` into `PG_OWN`).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10122-L10138), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L22615-L22619)

### 5. Live barcode scanning tears down native `MilesetSheet` and swaps to a web sheet mid-flow
- **Screen:** Food → Add food → Scan a barcode (`bclive`).
- **What feels off:** `Add food` starts inside a native `MilesetSheet`, then `shMap` returns `null` whenever `.bcam` or `<video>` mounts (`if (s.querySelector("video, .bcam")) return null;`). That forces `MilesetSheetPlugin` to dismiss and drop the user onto the CSS `.sheet.fadd` with an inline `<video>` frame and web buttons—then switches back to native UIKit once a barcode is read or `Type number` is tapped.
- **Suggested fix:** Present live barcode scanning via a native `AVCaptureSession` / `DataScannerViewController` sheet or embedded view controller inside `MilesetSheetPlugin` so scanning transitions stay native end-to-end.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L1439-L1445), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10185-L10233), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20851)

### 6. Global `Keyboard.setAccessoryBarVisible(false)` removes the `Done` key on web numeric inputs
- **Screen:** Web-rendered forms across Food (`Race fueling` `#fp-temp`, `#sw-pre`, `#sw-post`, `#sw-oz`, `#sw-min`), Weight (`#w-lb`), Meal prep (`#mp-avoid`), and Comments (`#cm-cq`).
- **What feels off:** At startup on native iOS, `Keyboard.setAccessoryBarVisible({isVisible: false})` hides the iOS keyboard toolbar globally. While `MilesetSheetPlugin` adds its own `HintBar` toolbar for native sheets, web inputs with `inputmode="decimal"` or `"numeric"` (which have no Return key on iOS) are left with no keyboard `Done` button to dismiss the pad.
- **Suggested fix:** Keep `setAccessoryBarVisible` enabled while web-DOM inputs are outside `MilesetSheet`/`MilesetPages` (or migrate those remaining forms into `PG_OWN`/`OWN_SHEET`).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L6757), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10123-L10137), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L23553-L23557)

### 7. Several slide-ups in Food, Recovery, Profile, and Notifications still use web `.sheet` modals instead of native sheets
- **Screen:** Food (`Start a fast` `.fas`, `You're fasting` `.faa`), Recovery (`.pa-sh` metric range sheet), Profile (`What's new` full list `.wnew`), Notifications (`.nask` permission/calendar sheet).
- **What feels off:**
  - `Start a fast` (`.fas`) renders a web sheet with a grey pill `<input type="time">` (`fa-ln input`), a custom `.fa-seg` radio bar, and no top navigation bar (`Cancel` / `Done`).
  - `You're fasting` (`.faa`) renders a web sheet with three stacked buttons (`Just now, end my fast`, `Before the fast`, `Keep fasting`) instead of a native confirmation dialog (`OWN_SURE` / `MilesetAsk`) or action sheet.
  - The Recovery metric popup (`.pa-sh`, when shown) renders a web sheet with a bottom `Close` pill rather than top-right `Done`.
  - `Profile → What's new` (`.wnew`) opens a CSS web sheet even though launch update pop-ups use native Swift `MilesetUpdatePlugin`.
  - `.nask` is explicitly excluded from `OWN_SHEET` (`.asks:not(.nask)`), leaving notification permission/calendar prompts as CSS sheets.
- **Suggested fix:** Route `.fas`, `.wnew`, `.nask`, and `.pa-sh` (with native/snapshot chart rendering) through `OWN_SHEET`, and route `.faa` through `MilesetAsk` (`UIAlertController` `.actionSheet`/`.alert`).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L858), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3413-L3414), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L9447-L9470), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L19992-L20012), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20335-L20381), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L20797), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21587-L21598)

### 8. Primary tabs and all non-Settings push screens rely on `WKWebView` transitions and JS-emulated gestures
- **Screen:** `Food`, `Recovery`, `Progress`, `Notifications`, `Friends`, `Profile` (`person`), `Clubs` (`crews`, `crew`), `Medals`, `Meal prep`, `Race fueling`, `Weigh-in`, `What Pro did for you`, `Train with your cycle`, `More for you`, and all `t-*` / `p-*` sub-pages.
- **What feels off:** Unlike Settings (`PG_OWN`, which uses `UINavigationController`), tapping a row in Food, Recovery, Progress, Notifications, or Friends uses a DOM cross-fade (`ViewTransition` / `@keyframes ui-in`) on forward navigation rather than an iOS horizontal push, relies on JS `cloneNode` + `requestAnimationFrame` (`EDGE = 32`, `LAG = 17`) for edge-swipe back, and translates `#app` behind `#ptr` for pull-to-refresh instead of native `UIRefreshControl` elasticity.
- **Suggested fix:** Add list/detail screens without complex SVG/canvas charts (`notifs`, `crews`, `friends`, `medals`, `meals`, `prorecap`) to `PG_OWN`, and align remaining web transitions with native horizontal slide keyframes.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L2330-L2359), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L8501-L8628), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21019), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21185-L21245), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21329-L21378)

### 9. `Notifications` (`notifs`) shows plain `"Loading"` text instead of a skeleton and lacks button press feedback
- **Screen:** Notifications (`notifs`, opened from the header bell).
- **What feels off:** While `Food`, `Friends`, `Profile`, and `Clubs` display `skBox(...)` skeleton bars while loading, `ntHtml()` renders `<div class="ne" role="status"><p>Loading</p></div>`, causing a full-screen layout jump when rows load. Its empty/error CTA (`.ne button`) and inline `Needs an answer` confirm button (`.nr-b button.y`) also use inverted ink-on-background pills rather than Mileset's accent/grouped row patterns, and `.ne button` has no `:active` pressed state.
- **Suggested fix:** Render a `skBox` skeleton matching `.ng` grouped notification rows while `nt.d` is pending, and give `.ne button` an explicit `:active:where(:not(.np))` press state and consistent Mileset button styling.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3250-L3277), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L11137-L11150)

### 10. Recovery & Progress charts have inconsistent interactivity, stretched SVGs, and `3 months` data-arrival jumps
- **Screen:** Recovery (`paRecovery`), Progress (`paProgress`, `t-miles`), `Sleep` / `HRV` / `Resting HR` (`dpHtml`), and `.pa-sh` metric sheet.
- **What feels off:**
  - `tChart` and `dpChart` (`Month` / `3 months`) support finger scrubbing with live numeric readouts, whereas `paSpark` (inside Recovery and `.pa-sh` 7D–90D popup), `paVolume` (`Time trained` / `Weekly volume`), and `Weekly miles` (`S.miles`) do not respond to tap or drag at all.
  - `paSpark` and `paVolume` render `<svg viewBox="0 0 320 ..." preserveAspectRatio="none">`, horizontally stretching circular `.pa-dot` endpoints (`r="3.5"`) and bar proportions across phone widths, whereas `dpChart` measures container width `W`.
  - In `dpHtml`, switching to `3 months` shows an inline `"Loading older nights…"` text line under the chart (`dpLoad`) and then abruptly inserts bars/points and updates `Your normal / Lowest / Highest` when `/api/nights` returns, shifting layout below it.
- **Suggested fix:** Measure container width in `paSpark`/`paVolume` (matching `dpChart`) so circles and bar strokes never stretch, add touch-scrubbing with selection haptics to `.pa-sh` and `paVolume`, and reserve chart height or show a skeleton shimmer while `dpOld === "wait"`.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4238-L4249), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L15024-L15051), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21417-L21438), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21587-L21598), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21687-L21777), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21816-L21830)

### 11. `Weight and calories` (`t-body`) range switcher buttons are ~28px tall (under 44pt)
- **Screen:** Progress → Weight and calories (`t-body`, `bodyCards`).
- **What feels off:** The `.wrng` `6 wk | 4 mo` segmented control in the `Body weight` card header sets `padding: 5px 9px` (~28px total height) with no `min-height: 44px` and no `::after` hit-target expander (unlike `.pa-seg` and `.ci-wk`), making it hard to tap cleanly without hitting the card or header.
- **Suggested fix:** Add `min-height: 32px` plus a `::after { inset: -6px -4px }` hit-area expander (or `min-height: 44px`) on `.wrng button`.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L856), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L8821), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L8834), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L15054)

### 12. Horizontal pill strips (`Recent foods` on Food and club/profile pills on Friends) clip mid-word at scroll edges
- **Screen:** Food (`renderFood`) and Activities → Friends (`cmFriendsHtml`).
- **What feels off:** Both `.qx-rec1.fz-rec` (`margin-right: -16px; padding-right: 16px`) and `.a6-f.cm-pills` scroll horizontally past the viewport edge with no `mask-image` edge fade, slicing the last visible chip mid-letter (visible in `food-01.jpg` and `friends-01.jpg`).
- **Suggested fix:** Apply a subtle right-edge CSS `mask-image` gradient (matching native scrollable chip strips) whenever `.qx-rec1.fz-rec` or `.cm-pills` overflows horizontally.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L464-L465), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4314), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L9375), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10409)

### 13. `Edit food` shows lowercase `MEALS` keys (`breakfast`, `snacks`) in its native meal picker
- **Screen:** Food → Tap a logged food → Edit food (`openFoodEdit`).
- **What feels off:** `Add food` (`foodSheetRender`) passes `MEAL_H[m].replace("Snacks", "Snack")` (`Breakfast`, `Lunch`, `Dinner`, `Snack`) to the native `SegCell`, whereas `openFoodEdit` passes raw `m` keys (`breakfast`, `lunch`, `dinner`, `snacks`), producing inconsistent lowercase/plural capitalization in the identical native segment bar.
- **Suggested fix:** Map each `MEALS` key in `openFoodEdit()` through `MEAL_H[m].replace("Snacks", "Snack")` to match `Add food`.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L9645), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L9668)

### 14. `Meal prep` (`meals` / `mealsIOS`) mixes nested cards, un-animated `<details>` accordions, and a long disabled button state
- **Screen:** Food → Meal prep / Grocery list (`meals`).
- **What feels off:** `mealForm()` places an inset-grouped `.lgA-card` inside a `<section class="card form">` box (boxes inside boxes), wraps `.mp-h` (`Average day: ...`) onto two lines in narrow headers, and disables the `Make my plan` button (`Making your plan… (up to a minute)`) with no skeleton or progress indicator for up to 60 seconds. In `mealsIOS()`, `<details class="mp-m">` rows snap open/closed with no height transition (only rotating `.rchev`).
- **Suggested fix:** Remove the outer `.card.form` wrapper around `mealForm()` so `.lgA-card` sits under an `.ed-h` heading (matching `mealsIOS`), animate recipe expansion (or navigate to a detail view), and show a `skBox` skeleton state while `v.busy` is active.
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L5381-L5409), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10266-L10289), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L22643-L22648)

### 15. Remaining web patterns on `Clubs`, `Person` (`Profile`), and deep-link invites (`cmJoinShow`)
- **Screen:** Clubs (`crews`, `crew`), Public Profile (`person`), Deep-link Friend/Club Invite overlay (`cmJoinShow`).
- **What feels off:**
  - `Clubs` (`crewsHtml`) stacks two loud full-width pill buttons (`Start a club` primary + `Join a club` secondary) inside a single `.cm-card.cm-empty` box.
  - `Club detail` (`crewHtml`) renders an external `<a target="_blank">Directions</a>` web link, a flat unhighlighted `Show everyone` button (`.cm-more`), custom CSS `<u><s>` leaderboard bars (`.cm-board`), and side-by-side row actions where the `Kudos` button (`.cm-k`) shrinks below `44pt` wide when showing only the icon or a single digit (`min-width` unset).
  - `Public profile` (`cmPersonHtml`) renders an inert 8-week CSS `<i>` bar chart (`.cm-wk`) with no numbers, dates, or tap readout alongside a custom CSS toggle (`.cm-sw`).
  - `cmJoinShow` (`.cm-join`) fades in a full-screen `position: fixed` web overlay via `@keyframes ui-fade` instead of a native sheet or modal presentation.
- **Suggested fix:** Give `.cm-k` `min-width: 44px`, separate `Start a club` / `Join a club` into quiet inset list rows or a single action, render the 8-week activity bars using `tChart` / `qxMini`, and present `cmJoinShow` inside a native sheet (`OWN_SHEET`).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L497), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L528-L545), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10472-L10529), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L10781-L10790)

### 16. Missing `:active` pressed feedback and scale-only tap states on non-native interactive controls
- **Screen:** Food (`Start a fast` button `.fa-go`), Notifications (`.ne button`), Friends/Clubs (`.cm-more`, `.cm-by`, `.cm-with`, `.cm-cnt button`), and Recovery/Progress cards (`.pa-tap`, `.pa-pr`).
- **What feels off:** `.fa-go` (`Start a fast`), `.ne button` (`Add a friend` / `Try again`), `.cm-more` (`Show everyone`), `.cm-by` (post author header), `.cm-with` (partner row), and `.cm-cnt button` (profile counters) lack any `:active:where(:not(.np))` visual state, so taps feel unresponsive compared to `.srow` / `.qx-r`. Meanwhile `.pa-tap` and `.pa-pr` only shrink (`transform: scale(.97)`) instead of using iOS row highlight (`background: var(--press)`).
- **Suggested fix:** Add `:active:where(:not(.np))` press feedback (`background: var(--press)` for list/row buttons like `.cm-more`, `.cm-by`, `.cm-with`, `.pa-pr`, and opacity/background press for `.fa-go`, `.ne button`, `.cm-cnt button`).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L490), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L521-L534), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3277), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3406), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4188-L4189), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4266)

### 17. Mixed icon stroke weights (`1.5px` to `2.5px`) and sub-`11px` dynamic chart micro-labels
- **Screen:** Food (`Weekly average`), Recovery (`paRecovery`), Progress (`paProgress`, `qx-r`), Notifications (`notifs`), Profile, and Friends.
- **What feels off:** Standard `ic()` icons draw at `stroke-width: 2`, empty state icons use `1.5` (`.estate > svg.ic`) or `1.6` (`.ne .ic`), Friends kudos and Notification bell/avatars use `1.75`, while list chevrons vary between `2` (`.cm-ch`) and `2.5` (`.qx-r .rchev`). In `Food → Weekly average` (`qx`, `.fz-wk`), `.qx-fn` uses `min(var(--fs-11), 2.9vw)`, which scales below `11px` on compact iPhones (`320–375pt` wide), below Apple's `11pt` Caption2 minimum.
- **Suggested fix:** Standardize icon stroke weights across custom SVGs to match Apple SF Symbol weights (~`1.75–2px`) and clamp `.qx-fn` at `11px` minimum (moving values into the touch/axis summary if horizontal slots tighten).
- **File & lines:** [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L170), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L478), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L497), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3248-L3274), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3933), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4299), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L4318)

### 18. Native Swift Dynamic Type caps, single-line scaling, and `TrioCell` 40pt delete button
- **Screen:** Native `MilesetSheet`, `MilesetPayPage` (`Mileset Pro` paywall), and `MilesetUpdatePlugin` (`What's new` pop-up).
- **What feels off:**
  - `MilesetSheetPlugin` caps `BlankView`, `ColsCell`, `GridCell`, `PickCell`, and `TrioCell` at `.extraExtraLarge` or `.accessibilityMedium`, uses single-line truncation/scaling (`minimumScaleFactor = 0.6` / `0.7`), and sizes `TrioCell`'s remove button (`gone`) at `40pt` wide (`< 44pt`).
  - `MilesetPayPage` (`PayScore` / `PayRecovery`) constrains `score` and `amount` (`44pt` bold) to `numberOfLines = 1` with `minimumScaleFactor = 0.5`.
  - `MilesetUpdatePlugin` caps Dynamic Type at `.accessibility2` and sizes the inner Back icon label at `22×26` inside `.glass` / `.bordered`.
- **Suggested fix:** Expand `TrioCell`'s delete hit width to `>= 44pt`, allow wrapping instead of `0.5` shrinking at Accessibility sizes on `MilesetPayPage` and `PickCell`, and verify `RoundButton` enforces `frame(minWidth: 44, minHeight: 44)`.
- **File & lines:** [MilesetSheetPlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetSheetPlugin.swift#L327), [MilesetSheetPlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetSheetPlugin.swift#L870-L889), [MilesetSheetPlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetSheetPlugin.swift#L973-L999), [MilesetPayPage.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetPayPage.swift#L209), [MilesetUpdatePlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetUpdatePlugin.swift#L134), [MilesetUpdatePlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetUpdatePlugin.swift#L209-L210)

---

## Weak / Unsure Items (Verify on Device/Simulator)

1. **`MilesetUpdatePlugin.close()` uses an unconditional `0.2s` ease-in animation without checking `still` (`isReduceMotionEnabled`)**
   - `open()`, `turnTo()`, and `showSmall()` switch transitions when Reduce Motion is enabled, whereas `close()` runs `withAnimation(.easeIn(duration: 0.2))` unconditionally (`opacity` fade). Mild because it only fades out opacity, not scale/translation.
   - [MilesetUpdatePlugin.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetUpdatePlugin.swift#L73-L98)
2. **Legacy `.fd-ring .pg` ring animation lacks a `@media (prefers-reduced-motion: reduce)` override**
   - Animates `stroke-dashoffset` over `0.5s`, though `.fz` (the active Food screen) uses `.fz-meter` rather than `.fd-ring`.
   - [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3349)
3. **`What Pro did for you` (`prorecap`) remains a web DOM page outside `PG_OWN`**
   - Infrequent screen (shown near trial end or start of month) featuring a two-column HTML comparison table (`.pw-tb.prc`) and centered `.linkbtn`; works functionally, but visually drops out of native Settings.
   - [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L12396-L12406)
4. **`MilesetPayPage.swift` `PayAllPage` table rows lack combined VoiceOver row grouping**
   - `See all` renders three views per row in an `HStack` (`name`, `free`, `pro`) without `.accessibilityElement(children: .combine)` / custom value summary. Visually native, mainly a VoiceOver ergonomics check.
   - [MilesetPayPage.swift](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/ios/App/App/MilesetPayPage.swift#L543-L562)
5. **`ibar.tight` hides back-button text completely on narrow sub-screens**
   - When a web-pushed screen's centered title touches the back button (small phones or large text), `.ibar.tight .ibar-back span` sets `display: none` so only a chevron `<` remains instead of shrinking/truncating `"Back"`. May rarely trigger on screens with short titles (`Sleep`, `HRV`, `Clubs`).
   - [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L3863), [index.html](file:///c:/Users/matth/Documents/agent-work/Hybrid-antigravity/index.html#L21325-L21327)

---

## Could Not Judge Without a Simulator / Device

The following require an actual iOS simulator or iPhone running iOS 16–26+:
- **Liquid Glass & live backdrop blur:** Appearance and legibility of `.tabbar` / `MilesetBarPlugin` glass capsule folding, `MilesetUpdatePlugin` `.ultraThinMaterial` and `.glass` / `.glassProminent` buttons, and `.ibar` / `.sheet` translucent headers over scrolling dark & light cards.
- **Real animation & gesture physics (120Hz frame pacing):** Feel of native `UINavigationController` interactive pop vs JS-emulated `#swipe-under` (`cloneNode` + `LAG = 17` edge-swipe), `#ptr` vs `UIScrollView` overscroll bounce, food swipe-to-delete (`fd-sw`) snap, `MilesetUpdatePlugin` / `.nlk` carousel physics, and gesture interruption mid-flight.
- **CoreHaptics & Taptic Engine feel:** Precision, timing, and intensity of `MilesetHapticsPlugin.finish` vs `HAP_ACT` suppression window (`400ms`), picker ticks (`hpk`), and chart scrub haptics.
- **Software keyboard geometry & scrolling:** Exact keyboard height vs `MilesetSheet` detents and web inputs (`#fp-time`, `#sw-*`, `#w-lb`, `#mp-avoid`, `#cm-cq`), whether `Keyboard.setResizeMode({mode: "native"})` keeps fields clear of the keyboard, and dismissal feel with `setAccessoryBarVisible({isVisible: false})`.
- **Live camera (`bclive`), StoreKit 2 sheets, Safari `Browser.open`, and Apple Health / Push permission dialogs.**

---

## Screens & States Inspected (Light & Dark)

- **Food:** Main `Food` tab (`renderFood` calm & standard modes, 7-day strip, hero meter, `Recent foods` horizontal chips, `Weekly average` & empty state, `Copy yesterday's meal`), `Add food` sheet (`openFoodAdd` menu, `Photo`, `Describe it`, `aiconsent`, `estimate`, `recent`, `manual`, AI/photo/camera error states, `skBox` estimating state), `Live barcode scan` (`bclive`, camera permission/timeout error, manual `#bc-code` lookup), `Edit food` (`openFoodEdit`, scale/nutrition/meal/day, fasting-conflict prompt), `Fasting` (`faCard`, `faPaused`, `faNote`, `Start a fast` `.fas`, `You're fasting` `.faa`), `Food targets` (`fuel`), `Race fueling` (`fuelplan`), `Meal prep` & `Grocery list` (`meals`, `mealsIOS`, free lock/AI-off/empty/busy states), `Weigh-in` (`weight`), plus `.qx-sh` sheets (`next`, `around`, `copy`, `avg`).
- **Recovery & Charts:** Main `Recovery` tab (`paRecovery`, `rcRows`, empty/learning states, Garmin/WHOOP tiles, `tChart` & `recTrends` 14D/30D), `.pa-sh` metric sheet (7D/14D/30D/90D & empty state), `Sleep` / `HRV` / `Resting HR` detail pages (`t-sleep`, `t-hrv`, `t-rhr` with `Week`/`Month`/`3 months`, loading older nights, empty state), plus `.qx-sh` sheets (`fresh`, `stages`, `nights`, `how`).
- **Progress:** Main `Progress` tab (`paProgress`, `pgClean`, `moreRows`, `paChecked`, empty state), `Training load` (`p-load`, `loadDetail`), `Fitness and form` (`p-fit`, `fitDetail`), `Training focus and zones` (`p-focus`, `focusDetail`), `Race predictions` (`t-races`), `Training paces` (`t-paces`), `Weekly miles` (`t-miles`), `Strength progress` (`t-strength`, `paStrength`), `Personal records` (`t-records`, `paRecords`), `Weight and calories` (`t-body`, `bodyCards`), `Easy and hard time` (`t-easy`), `Your setup` (`t-setup`), and `.qx-sh` sheet (`vol`).
- **Friends & Clubs:** `Activities → Friends` feed (`cmFriendsHtml`, `skBox` loading, `feedErr` retry, empty states, requests, `Share workouts automatically`), `Friends` list (`friends`, `cmPeopleHtml`), `Profile` (`person`, `cmPersonHtml`, own & friend states, empty/loading/error), `Medals` (`medals`), `Clubs` (`crews`), `Club detail` (`crew`, meetup RSVP, leaderboard, shared workouts, empty/loading/error), `Your invite link` (`invites`), Deep-link invite overlay (`cmJoinShow`), and community slide-ups (`CMS.*` including `talk` comments, `invite`, `share`, `ask`, `meet`, `blocked`, `report`).
- **Profile, Settings, Help & Notifications:** `Profile` (`pfPage`, `profileSheet` web & native `PG_OWN`), `Settings` (`settings`, account/sample/local), `Account and profile` (`set-acct`), `Body and goals` (`set-profile`, `hpk` height wheel), `Email` / `Password` / `Two-factor auth` (`set-email`, `set-password`, `set-2fa`), `Delete account` (`set-account`, `del-sheet`), `Devices and apps` (`set-watch`, `dvs` brand sheet), `Apple Health` (`set-health`), `Coaching and training` (`set-train`, `set-hr`, `set-paces`, `set-run`, `cycle`), `Notifications` inbox (`notifs`, loading, caught-up empty state, error retry, `Needs an answer` fold animation), `Notification settings` (`set-notif`, push states, `calCardHtml` calendar sync), `.nask` permission/calendar sheet, `Help and support` (`set-help`), `FAQ` (`faq`), `Health and safety` (`set-health-info`), `Sources` (`set-sources`), `Terms of use` (`set-terms`), `How Mileset works` (`set-about`), `What's new` (`updatePop` via `MilesetUpdatePlugin` & web `.wnew` list), `Report a problem` (`set-report`), `Reports` (`set-reports`), `More for you` (`foryou`), and `Mileset Pro` upgrade/recap flows (`MilesetPayPage`, `renderPaywall`, `giftUntil` creator pass, `prorecap`).
