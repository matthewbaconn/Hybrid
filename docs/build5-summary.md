# Mileset Build 5 Summary (Native Polish, Google Sign-In, Security & Review Readiness)

Branch: `gemini/ios-v5` (cut from latest `origin/gemini/ios-v4`, merged `690958b` cleanly).

---

## 1. What Changed per Screen (with Before / After Screenshots)

### Login & Sign Up (`login` / `signup` / `forgot` / `reset` / `2fa`)
- Added **Continue with Google** (`Sign up with Google`) directly beneath **Continue with Apple** with identical button size (`48px` height, full width, `12px` radius), white fill, dark text, SVG brand icon, and spacing.
- Added native iOS Google Sign-In (`MilesetGoogleAuthPlugin.swift`) using `ASWebAuthenticationSession` + PKCE (`CryptoKit`), accepted by `/api/auth/google` (`GOOGLE_IOS_CLIENT_ID` alongside `GOOGLE_CLIENT_ID`) and linking seamlessly when email matches.
- Enforced `>= 10` character passwords + free local breached/common blocklist (`api/totp.mjs`) with live password strength meter (`#pw-str`) and show/hide toggles across signup, reset, and password change (without locking out existing legacy accounts on login).
- Added optional authenticator app 2FA (`Settings -> Account -> Two-factor authentication`, migration `0061_auth_hardening.sql`) with 8 one-time backup codes; Apple & Google sign-in bypass 2FA cleanly.
- Updated password reset expiry to **30 minutes** via `hello@milesetapp.com` with uniform responses so account existence cannot be enumerated.
- Replaced bottom pink text links (`Back`, `Forgot your password?`, `New here? Create an account`) with a top-left chevron back button and native secondary button rows; added `autocomplete` + `App.entitlements` `associated-domains` (`webcredentials:app.milesetapp.com` & `applinks:app.milesetapp.com`) + `.well-known/apple-app-site-association`.
- **Screenshots:** [login-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/login-before.png) -> [login-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/login-after.png), [signup-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/signup-before.png) -> [signup-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/signup-after.png).

### Activities & Strava Waitlist Card (`activities`)
- Simplified empty-state Strava waitlist card to strictly one line (`"Strava is full right now."` + `[Join waitlist]`, switching to `"You're on the list. We'll let you know."` after joining), moving manual-logging and Garmin/Apple Health/WHOOP/Oura details outside the card.
- Replaced pink `Export workouts as CSV` and `Sync Strava now` text links with full-width native `.act-row-btn` buttons aligned cleanly with cards.
- **Screenshots:** [activities-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/activities-before.png) -> [activities-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/activities-after.png), [activities-wait-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/activities-wait-after.png).

### Post-Workout Sheet & Sharing (`apl` / `shs` / `recap`)
- Added prominent **Share** button (`apl-sh-top`) at the very top right of the post-workout slide-up sheet so sharing starts immediately without scrolling.
- Expanded stats grid (`.apl-st`) to display all available data (`Distance`, `Pace`/`Speed`, `Time`, `Avg HR` + Zone, `Max HR`, `Elevation`, `Calories`, `Cadence`, plus compact `Splits` breakdown) while omitting empty metrics.
- Put the route-drawn `Photo card` right at the top of `shareSheet` with a one-tap `"Share workout card"` button firing native `@capacitor/share` on iOS and `navigator.share` / download fallback on web.
- Replaced `"See the full workout"` pink links with clean full-width secondary buttons on both the post-workout sheet and workout recap.
- **Screenshots:** [post-workout-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/post-workout-before.png) -> [post-workout-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/post-workout-after.png).

### Coach Chat & Native Keyboard (`asks` / `#askform`)
- Added `@capacitor/keyboard@^8.0.0`, `capacitor.config.json` `Keyboard` config (`style: "DARK"`, `resize: "native"`), `MilesetViewController.swift` `overrideUserInterfaceStyle = .dark`, and startup calls to `Keyboard.setAccessoryBarVisible({ isVisible: false })` + `Keyboard.setStyle({ style: "DARK" })`.
- Converted `#ask-q` into an iMessage-style auto-growing `<textarea rows="1">` tucked neatly inside `.ask-f` next to the circular send button; enforced `>= 16px` font across all inputs/selects/textareas globally and `enterkeyhint` attributes (`send`, `done`, `next`, `search`).
- Added `"Informational only · not medical advice"` and a `"Report answer"` button on every assistant message (wired to `POST /api/report`).
- **Screenshots:** [coach-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/coach-before.png) -> [coach-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/coach-after.png).

### Alignment, Slide-Up Sheets & Swipe-Back (`today` / `settings` / `set-run` / all views)
- Fixed `input[type="time"]` / `07:00 AM` overflow on `Workout time` / `Running` (`min-width: 0; grid-template-columns: minmax(0, 1fr); -webkit-appearance: none; box-sizing: border-box`) and standardized all screens/cards to uniform `16px` gutter and `16px` card radius across both iPhone SE (`375pt`) and iPhone 16 Pro Max (`440pt`).
- Raised backdrop `.back` to `z-index: 120`, locked background scroll cleanly via `html.sheet-open` + `syncSheetLock()` (preserving and restoring exact `window.scrollY`, e.g., `120 -> 120`), and prevented background drags on dimmed overlays (`touch-action: none` on `.back`, `touch-action: pan-y; overscroll-behavior: contain` on `.sheet`).
- Upgraded left-edge swipe-back (`EDGE = 32`, `6px` activation threshold, opaque `var(--bg)` `#app.swiping` layer, light Leaflet clone strip cleanup) and added `user-select: none` / `-webkit-touch-callout: none` on buttons, tabs, headers, and cards plus `overscroll-behavior: none`.
- **Screenshots:** [workout-time-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/workout-time-before.png) -> [workout-time-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/workout-time-after.png), [today-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/today-before.png) -> [today-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/today-after.png), [settings-before.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/before/settings-before.png) -> [settings-after.png](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/build5-shots/after/settings-after.png).

---

## 2. Smoothness & Performance Notes (Measured Locally in Chromium Mobile Emulation)
- Left-edge swipe-back, sheet pull-down, and tab transitions animate strictly via compositor `transform: translate3d(...)` and `opacity` (zero layout thrash during drag).
- Background scroll lock on sheets uses `MutationObserver` + `syncSheetLock()` and restores exact scroll offsets (`120px -> 120px` verified in `tests/visual_screens.mjs`) immediately on dismiss start without waiting for CSS fade completion.

---

## 3. Bugs Found & Fixed During Build 5 Bug Hunt
1. **Top-left auth back arrow missing chevron:** `renderAuth()` called `ic("back")`, which returned an empty string; replaced with inline chevron SVG matching `.scrbar`.
2. **`07:00 AM` time input overflowing `.card.form` right edge:** Intrinsic WebKit `input[type="time"]` min-width expanded CSS grid label track; constrained with `min-width: 0; grid-template-columns: minmax(0, 1fr); -webkit-appearance: none; overflow: hidden`.
3. **Background scroll leak behind slide-up sheets & scroll jump on dismiss:** `.back` allowed touch scroll-through and `z-index: 40` sat close to overlays; raised to `120` with `html.sheet-open` lock and immediate unlock inside `closeMenu()`.
4. **Activities Export CSV button asymmetric right inset:** `.afoot` used negative/mismatched `padding-inline: 20px` inside padded `.wrap`; aligned to full width (`padding-inline: 0`).
5. **Post-workout stats truncation on 4+ metrics:** `.apl-st` single horizontal `grid-auto-flow: column` dropped Elevation/Max HR/Calories/Cadence/Splits; changed to responsive 3-column wrapping grid + splits preview.
6. **App Review AI reporting gap:** Coach chat lacked an inline `"Report answer"` flow; wired per-message report button to `POST /api/report` alongside `"Informational only · not medical advice"`.

---

## 4. What Matthew Must Do by Hand

### A. Google Cloud Console Setup (iOS Google Sign-In)
1. Open the existing **Mileset Google Cloud project** -> **APIs & Services -> Credentials**.
2. Click **Create Credentials -> OAuth client ID**.
3. Choose Application type: **iOS**.
   - **Name:** `Mileset iOS`
   - **Bundle ID:** `com.milesetapp.app`
4. Copy the generated **Client ID** (looks like `1234567890-abcdef.apps.googleusercontent.com`) and the **iOS URL scheme** (reversed Client ID: `com.googleusercontent.apps.1234567890-abcdef`).
5. Done in review (Dec 10): the iOS client ID `369316232487-otuhmp65iscsqafrvkt8lj737qn94jve.apps.googleusercontent.com` is `GOOGLE_IOS_CLIENT_ID` in `api/wrangler.toml` [vars] (public, not a secret; no Cloudflare change), and its reversed scheme is written into `ios/App/App/Info.plist` `CFBundleURLSchemes` (no Xcode setting needed).
6. Migration `0061` applies by itself on deploy (`api.yml`).

### B. Associated Domains & Apple Review (macOS / App Store Connect)
1. In Xcode -> **Signing & Capabilities**: verify **Associated Domains** (`applinks:app.milesetapp.com`, `webcredentials:app.milesetapp.com`) is enabled cleanly for your Team.
2. Done in review: `.well-known/apple-app-site-association` now uses Team ID 64M99NJFKH, and the reset link matches on the `#reset=` fragment. `_headers` serves it as `application/json`. With `webcredentials:app.milesetapp.com` and the sign-in fields marked `username` / `current-password` / `new-password`, iOS offers AutoFill and "Save password?" after sign-in once this PR is live (the file is not on main yet). Check it on the TestFlight build.
3. Run the Xcode simulator & TestFlight verification steps in [IOS-README.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/IOS-README.md) and review [docs/apple-review-checklist.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/apple-review-checklist.md).

---

## 5. What Was Not Runnable on Windows
- **Xcode compilation / iOS Simulator UI & hardware keyboard verification:** Windows host cannot execute `xcodebuild`, `MilesetGoogleAuthPlugin.swift`, `@capacitor/keyboard` UIKit native hooks, or on-device `ASWebAuthenticationSession` / HealthKit / StoreKit flows. Run `npm ci && npm run ios:sync && npm run ios:open` on macOS to verify native build and device behavior.
