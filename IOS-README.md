# Mileset iOS App (`com.milesetapp.app`) — Build & App Store Setup Guide

Mileset's iOS app packages the web UI locally inside Capacitor 8 (`ios/App/`) paired with native Swift plugins for **HealthKit**, **StoreKit 2**, and **Sign in with Apple**, backed by the Cloudflare API (`api.milesetapp.com`).

---

## 1. What's Included (Builds 1–4)

### Native iOS (`ios/App/`) — Builds 1–5
- **Xcode Project & Capabilities:** `MilesetViewController.swift` (forces dark interface style + dark keyboard across WKWebView), `App.entitlements` (HealthKit + Sign in with Apple + Associated Domains `applinks:app.milesetapp.com` & `webcredentials:app.milesetapp.com`), `TARGETED_DEVICE_FAMILY = 1` (iPhone only, Debug + Release), `Info.plist` (`ITSAppUsesNonExemptEncryption = NO`, `CFBundleURLTypes` `$(GOOGLE_IOS_URL_SCHEME)`, HealthKit/Camera/Photo descriptions), `PrivacyInfo.xcprivacy`, dark `#07080B` `LaunchScreen.storyboard`, rubber-banding/bounce disabled.
- **Native Google Sign-In (`MilesetGoogleAuthPlugin.swift`):** Uses `ASWebAuthenticationSession` + PKCE (`CryptoKit` SHA-256) with the iOS OAuth client ID so Google sign-in works natively inside iOS (with zero third-party Google SDK bloat) and shares `/api/auth/google` + same-email account merging.
- **Native Keyboard & Polish (`@capacitor/keyboard@8.0.0`):** Accessory bar (`▲ ▼ ✓`) hidden, dark keyboard system appearance, `16px+` inputs (zero iOS focus zoom), auto-growing iMessage-style coach composer, native backdrop-locked slide-up sheets (`z-index: 120`, scroll position preserved), top prominent post-workout Share button (`@capacitor/share`), and 1:1 edge swipe-back.
- **HealthKit (`MilesetHealthKitPlugin.swift`):**
  - Reads workouts (run, walk, ride, strength, swim), distance, duration, avg/max heart rate, active energy, steps, resting HR, HRV, and sleep.
  - Background delivery observer (`HKObserverQuery` + `enableBackgroundDelivery`) enabled only after tapping Connect.
  - Writes manual Mileset workouts back to Apple Health (when user accepts after logging), plus separate opt-in permission for writing logged meals (calories/protein/carbs/fat) to Apple Health.
- **StoreKit 2 (`MilesetStoreKitPlugin.swift` + `Mileset.storekit`):**
  - Products: `mileset_monthly` (\$12.99/mo, 7-day free trial) & `mileset_yearly` (\$79.99/yr, 7-day free trial) in subscription group **Mileset**.
  - Native paywall UI (`index.html`), Restore Purchases, `AppStore.showManageSubscriptions`, and background `Transaction.updates` listener. No Stripe/web pricing is ever shown inside the iOS app.
  - App Store Subscription Review screenshots ready at `ios/store/subscription-review/mileset-monthly.png` and `ios/store/subscription-review/mileset-yearly.png`.
- **Sign in with Apple (`MilesetAppleAuthPlugin.swift`):**
  - Native `ASAuthorizationController` prompt on Sign Up / Log In screens with `authorizationCode` exchange for an encrypted `apple_refresh_token` and automatic REST revocation (`appleid.apple.com/auth/revoke`) upon account deletion (`DELETE /api/account`).
- **Native Polish:** Local notifications (`@capacitor/local-notifications`) with user-selected daily workout & meal times, Haptics (`@capacitor/haptics`) on workout completion and meal save, native Share sheet (`@capacitor/share` + `@capacitor/filesystem`), serving-size scaling (`0.5×`/`1×`/`1.5×`/`2×`) on AI meal photo estimates, unsaved meal/workout draft recovery across expired `401` sessions, offline saved-plan banner, and Meta Pixel / Conversions API completely disabled for iOS traffic.

### Cloudflare Backend (`api/`), HQ & Website (`home/`, `privacy.html`)
- Migrations `0057_subscriptions_referrals.sql`, `0058_apple_refresh_token.sql`, `0059_comp_and_limits.sql`, `0060_webhook_events.sql`, `0061_auth_hardening.sql`.
- **Auth Hardening & Optional TOTP 2FA (`api/totp.mjs` + `api/worker.js`):** New/reset/changed passwords require `>= 10` characters and pass a free local breached/common blocklist (existing members stay unaffected on login). Email password resets expire in **30 minutes** via `hello@milesetapp.com` (uniform OK response). Optional authenticator app 2FA with 8 one-time backup codes in Settings -> Account (`Apple` & `Google` sign-in skip it).
- **Free vs. Paid Plan Enforcement (behind `PAYWALL_ENABLED`, default OFF):**
  - **Free:** Fixed training plan (no auto-adjust), workout & manual food logs, base calorie targets, 1 food photo/day, 3 coach questions/week, 1 active device connection (extra connections pause cleanly on downgrade and resume on upgrade), last 30 days of history.
  - **Mileset (Paid / Trial / Founding 100 / Comped / Active Referral):** Auto-adjusting plan, workout-dynamic calorie/macro targets, up to 30 food photos/day, all connected devices active, weekly meal prep + grocery list, race search & taper, Garmin watch workout push, unlimited coach, full history.
- **Owner-only HQ Comp Tool:** Grant `"Free for life"` or `"Free until <date>"` (with note + `comp_log` audit trail) and remove comp access directly in HQ `Members` or app owner view (`/api/admin/comp`).
- **Subscriptions, Refunds & Webhook Hardening:** `POST /api/billing/stripe/checkout`, `POST /api/billing/stripe/portal`, HMAC-verified Stripe webhook + full/partial refund ledger netting, JWS-verified Apple notifications, `webhook_events` replay rejection (`409`), duplicate-signup race (`409`) & shared-IP burst protection (`APPLE_LIMITER`), and strict photo upload MIME/magic-byte validation.
- **Reports & Review Guides:** `docs/review-notes.md`, `docs/app-privacy-answers.md`, `docs/pathway-report.md`, `docs/load-test-report.md`, `docs/security-report.md`, `docs/build4-review-for-claude.md`, `docs/build4-summary.md`.

### Environment Variables & Secrets Checklist (Never hardcoded in repo)
- `PAYWALL_ENABLED` (`1` when turning on subscriptions & 3/day photo quota)
- `IOS_LAUNCH_BANNER` (`1` when showing "Coming to the App Store in January" banner on `milesetapp.com/`)
- `AI_ASK_ALL` (`1` optional global AI opt-in enforcement before coach calls)
- `APPLE_BUNDLE_ID` (`com.milesetapp.app`), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_SIGNIN_PRIVATE_KEY` (ES256 `.p8` PEM), `APPLE_CLIENT_ID`
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`
- `GOOGLE_CLIENT_ID` (existing Web OAuth client), `GOOGLE_IOS_CLIENT_ID` (new iOS OAuth client ID in same GCP project)
- Xcode Build Settings / xcconfig: `GOOGLE_IOS_URL_SCHEME` (reversed iOS client ID, e.g., `com.googleusercontent.apps.<id>`)
- `.well-known/apple-app-site-association`: set `$(APPLE_TEAM_ID)` for Universal Links & iCloud Keychain AutoFill
- `APP_REVIEW_PASSWORD` (used only when running `tools/seed-app-review.mjs`)

---

## 2. How to Open & Run on Mac (Xcode)

> **Environment note:** Build 1 & Build 2 were written on Windows where Xcode/macOS Simulator cannot execute. Run these steps on your Mac:

1. **Pull branch and sync assets:**
   ```bash
   git checkout gemini/ios-v5
   npm ci
   npm run ios:sync
   ```
2. **Open Xcode:**
   ```bash
   npm run ios:open
   ```
   *(Or open `ios/App/App.xcodeproj` directly in Xcode 16+).*
3. **Signing & Capabilities:**
   - Select the **App** target -> **Signing & Capabilities**.
   - Pick your Apple Developer **Team** and ensure **HealthKit**, **Sign in with Apple**, **In-App Purchase**, and **Associated Domains** (`applinks:app.milesetapp.com`, `webcredentials:app.milesetapp.com`) capabilities show no warnings (`App.entitlements` is already linked).
   - Set **User-Defined Build Setting** `GOOGLE_IOS_URL_SCHEME` to your reversed Google iOS Client ID (e.g., `com.googleusercontent.apps.123456-abc`). See [docs/build5-summary.md](docs/build5-summary.md) for the Google Cloud Console setup steps.
4. **Enable Local StoreKit Testing in Simulator:**
   - In Xcode menu: **Product -> Scheme -> Edit Scheme -> Run -> Options**.
   - Set **StoreKit Configuration** to **`Mileset.storekit`**.
   - *(Tip: While testing local `.storekit` transactions against your dev Worker, set `APPLE_ALLOW_XCODE=1` in dev vars ONLY; never set `APPLE_ALLOW_XCODE` in production.)*
5. **Run on iPhone Simulator (iOS 17/18):**
   - Select an iPhone Simulator and hit **Cmd+R**.
   - Check Xcode's **Debug -> StoreKit -> Manage Transactions** window to test free trials, renewals, refunds, and Restore Purchases.

---

## 3. App Store Connect & Cloudflare Release Checklist

1. **App Store Connect -> Subscriptions:**
   - Create Subscription Group **`Mileset`**.
   - Create `mileset_monthly` (\$12.99/mo) and `mileset_yearly` (\$79.99/yr), each with an Introductory Offer: **7-day Free Trial**.
2. **App Store Connect -> App Privacy:**
   - Fill out using [docs/app-privacy-answers.md](docs/app-privacy-answers.md).
3. **App Store Connect -> Subscription Review Screenshots:**
   - Upload `ios/store/subscription-review/mileset-monthly.png` and `ios/store/subscription-review/mileset-yearly.png`.
4. **App Store Server Notifications V2 (App Store Connect -> App Information):**
   - Production & Sandbox Server URL: `https://app.milesetapp.com/api/billing/apple/notifications` (Version 2 Notifications).
5. **Backend Migration & Secrets (when ready to launch):**
   - Apply D1 migrations `0057`–`0061` (`cd api && npx wrangler d1 migrations apply hybrid --remote`).
   - Configure Sign in with Apple revocation secrets (`APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_SIGNIN_PRIVATE_KEY`, `APPLE_CLIENT_ID`), Google iOS Sign-In (`GOOGLE_IOS_CLIENT_ID`), Stripe Checkout/Webhook secrets (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`), and feature flags (`PAYWALL_ENABLED=1`, `IOS_LAUNCH_BANNER=1` when ready).
5. **Seed App Review Demo Account:**
   ```bash
   APP_REVIEW_PASSWORD="your-strong-password" node tools/seed-app-review.mjs --remote
   ```
   Then paste the email/password and notes from [docs/app-review-notes.md](docs/app-review-notes.md) into App Store Connect.
6. **Simulator Screenshots for Verification:**
   Capture screenshots in Simulator of: Paywall modal, Settings -> Devices & apps (Apple Health Connect), Settings -> Delete Account confirmation, and Settings -> Notifications.

---

## 4. Test Commands (macOS / Linux / CI)
```bash
# Build 4 & Build 5 backend, limits, auth hardening, security, visual & bug-hunt checks:
node tests/auth_hardening.mjs
node tests/billing.mjs
node tests/stripe_and_ai.mjs
node tests/comp_access.mjs
node tests/plan_limits.mjs
node tests/security.mjs
node tests/security_deep.mjs
node tests/app_review_checks.mjs
node tests/visual_screens.mjs
node tests/bug_hunt_build5.mjs
node tests/e2e_pathways.mjs

# Web, brand, design, Apple Health & launch-risk tests:
node tests/design_guard.mjs
node tests/syntax_all.mjs
node tests/meta_pixel.mjs
node tests/ios_app.mjs
node tests/ios_readiness.mjs
node tests/apple_health.mjs
node tests/launch_risks.mjs

# Live remote smoke check (requires bash, GNU date or macOS coreutils gdate, & Cloudflare auth):
bash tests/health.sh

# Local 100-user load test (throwaway temp SQLite DB, fake email only):
node tools/load-test.mjs

# Read-only Garmin workout delivery check (pass --remote for prod D1):
node tools/garmin-delivery-check.mjs --remote
```
