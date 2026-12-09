# Mileset iOS (Capacitor v1)

This branch adds the first iOS wrapper for Mileset using **Capacitor 8** with the existing HTML/CSS/JS app bundled locally inside the app (no remote URL shell) and the live Cloudflare Worker API (`https://hybrid-api.hybridapp.workers.dev`) preserved.

## How to open and run in Xcode on your Mac

### Prerequisites
- Mac with **Xcode** (15 or newer; uses Swift Package Manager, so CocoaPods is **not** required)
- **Node.js 22+** and npm
- An **Apple Developer** account (your free Apple ID team works for running on your own plugged-in iPhone; a paid Apple Developer Program membership is needed for TestFlight / App Store distribution)

### Steps
1. Fetch and check out this branch:
   ```bash
   git fetch origin
   git checkout gemini/ios-v1
   ```
2. Install JS dependencies and build the bundled `www/` + `ios/App/App/public/` files:
   ```bash
   npm install
   npm run ios:sync
   ```
   > **Note:** `www/` and `ios/App/App/public/` are gitignored so iOS build artifacts stay out of the live Cloudflare Pages deploy. Always run `npm run ios:sync` after pulling changes or editing `index.html`, `plan.js`, or `units.js`.
3. Open the Xcode project:
   ```bash
   npm run ios:open
   # or: open ios/App/App.xcodeproj
   ```
   Open `App.xcodeproj` (Capacitor 8 resolves plugins via Swift Package Manager in `ios/App/CapApp-SPM/Package.swift`).
4. Wait for Xcode to finish resolving Swift packages (`capacitor-swift-pm`, `CapacitorApp`, `CapacitorBrowser`, `CapacitorCamera`, `CapacitorSplashScreen`, `CapacitorStatusBar`).
5. In Xcode, select the **App** project → **App** target → **Signing & Capabilities**:
   - Choose your **Team**
   - Confirm or update **Bundle Identifier** (currently `com.milesetapp.app`)
6. Select an iPhone Simulator or your connected iPhone and press **Run** (`Cmd + R`).
   - Testing camera capture (`Take photo`) requires a physical iPhone; the iOS Simulator has no camera and will display the app's fallback state (`Choose from library` or `Enter manually`).

---

## What's done

- **Capacitor 8 iOS project (`ios/`):** Bundled web app via `tools/ios-prepare.mjs` (`www/` → `ios/App/App/public/`), dark launch screen (`#07080B`), `1024x1024` Mileset app icon, and `Info.plist` camera/photo usage descriptions (`NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, `NSPhotoLibraryAddUsageDescription`).
- **Cloudflare API without backend changes:** `CapacitorHttp` is enabled in `capacitor.config.json` so API requests route through native `URLSession` without WKWebView CORS blocks against `hybrid-api.hybridapp.workers.dev`.
- **Auth, password reset, and watch OAuth:**
  - Email/password login, sign-up, and forgot-password email requests work against the existing API.
  - Deep-link listener (`@capacitor/app`) handles `#reset=<token>` links if opened in-app.
  - Garmin, Strava, and device OAuth open in `SFSafariViewController` (`@capacitor/browser`) and automatically refresh `/api/me` when closed so the linked status updates right away.
- **Native meal photo flow (`@capacitor/camera`):**
  - Open **Food → Add food → Photo** (or **Today → Add food → Take a photo of your food**) to take a photo with the native camera or pick from your photo library.
  - Specific permission error messages direct users to **iPhone Settings → Mileset → Camera / Photos** with one-tap fallbacks to Photo Library or manual entry.
  - **AI permission prompt:** Before any meal photo is sent to `/api/food/analyze`, the app asks for permission and explains that the photo is sent to Anthropic solely to estimate calories and macros.
  - **Editable estimate:** AI results open in an editable review screen (food name, calories, protein, carbs, fat, meal selector, live totals) before saving to the food diary.
  - Clear failure states with **Try again**, **Retake photo**, and **Enter manually** actions; manual entry and barcode scanning remain available.
- **Meta Pixel & server-side CAPI disabled on iOS:** `px` detects native Capacitor iOS and disables both browser `fbq` loading and the `/api/signup` `px` payload (so the Worker never fires a Conversions API sign-up event for iOS app traffic). The website and live web app are unchanged.
- **PWA install prompts removed on iOS:** Hidden `Get app` header button, `Add to Home Screen` sheet, `beforeinstallprompt`, Home Screen notification prompt, and service worker registration in the iOS build.
- **Tests:** Added `tests/ios_app.mjs` covering iOS auth/reset/OAuth, meal photo flow, Meta Pixel opt-out, and PWA prompt removal, alongside existing web test checks.

---

## What's left (for later iterations)

- **Mac / Xcode build & real-device QA:** Compiling the Xcode project and testing on a physical iPhone (cannot be run from Windows).
- **Native push notifications (APNs):** Web Push isn't supported in `WKWebView`; `Settings → Notifications` directs users to the Calendar sync link for workout alerts until native APNs (`@capacitor/push-notifications` + Worker APNs delivery) is added.
- **Native Sign in with Apple / Google Sign-In:** Web Google Sign-In is hidden in the iOS app (`capacitor://localhost` is not a web OAuth origin and Google blocks `WKWebView` OAuth). Email/password works now; before App Store release, you can add native Sign in with Apple / Google Sign-In if desired.
- **Auto-closing OAuth sheet:** When Garmin or Strava finishes OAuth in `SFSafariViewController`, the Worker redirects to `https://app.milesetapp.com/?garmin=connected` and the user taps **Done** in the top corner to return to the app. Adding Universal Links (`apple-app-site-association`) or a custom-scheme redirect later can close the sheet automatically.
- **Native HealthKit:** Apple Health continues to sync via the iPhone Shortcut; native HealthKit (`@capgo/capacitor-health` or custom Swift) can be added later.

---

## What needs Matthew

1. **Test on your Mac & iPhone:** Run `npm install && npm run ios:sync && npm run ios:open`, select your Team in Xcode, and run on your iPhone to verify login, password reset, Garmin/Strava connect, and the Food photo flow.
2. **Confirm Bundle ID & Signing:** Verify `com.milesetapp.app` (or set your preferred bundle ID in Xcode and `capacitor.config.json`).
3. **App Store Connect / Privacy:** When ready to ship to TestFlight/App Store, set up the App Store Connect listing and confirm App Privacy answers (meal photos sent to Anthropic on user consent; no Meta Pixel / third-party ad tracking in the iOS build).
4. **Review & approve PR:** Nothing on this branch affects `app.milesetapp.com`, `milesetapp.com`, or the Cloudflare Worker until you review and approve it.
