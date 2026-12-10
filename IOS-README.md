# Mileset iOS App (`com.milesetapp.app`) — Build & App Store Setup Guide

Mileset's iOS app packages the web UI locally inside Capacitor 8 (`ios/App/`) paired with native Swift plugins for **HealthKit**, **StoreKit 2**, and **Sign in with Apple**, backed by the Cloudflare API (`api.milesetapp.com`).

---

## 1. What's Included (Build 1 + Build 2)

### Native iOS (`ios/App/`)
- **Xcode Project & Capabilities:** `MilesetViewController.swift`, `App.entitlements` (HealthKit + Sign in with Apple), `Info.plist` (`NSHealthShareUsageDescription`, `NSHealthUpdateUsageDescription`, Camera, Photo Library), `PrivacyInfo.xcprivacy`, complete multi-size `AppIcon.appiconset` (no alpha channel), dark `#07080B` `LaunchScreen.storyboard`, rubber-banding/bounce disabled.
- **HealthKit (`MilesetHealthKitPlugin.swift`):**
  - Reads workouts (run, walk, ride, strength, swim), distance, duration, avg/max heart rate, active energy, steps, resting HR, HRV, and sleep.
  - Background delivery observer (`HKObserverQuery` + `enableBackgroundDelivery`) enabled only after tapping Connect.
  - Writes manual Mileset workouts back to Apple Health (when user accepts after logging), plus separate opt-in permission for writing logged meals (calories/protein/carbs/fat) to Apple Health.
- **StoreKit 2 (`MilesetStoreKitPlugin.swift` + `Mileset.storekit`):**
  - Products: `mileset_monthly` (\$12.99/mo, 7-day free trial) & `mileset_yearly` (\$79.99/yr, 7-day free trial) in subscription group **Mileset**.
  - Native paywall UI (`index.html`), Restore Purchases, `AppStore.showManageSubscriptions`, and background `Transaction.updates` listener.
- **Sign in with Apple (`MilesetAppleAuthPlugin.swift`):**
  - Native `ASAuthorizationController` prompt on Sign Up / Log In screens with email-matching account linking on backend (`POST /api/auth/apple`).
- **Native Polish:** Local notifications (`@capacitor/local-notifications`) with user-selected daily workout & meal times, Haptics (`@capacitor/haptics`) on workout completion and meal save, native Share sheet (`@capacitor/share` + `@capacitor/filesystem`), offline saved-plan banner, and Meta Pixel / ATT completely disabled on iOS.

### Cloudflare Backend (`api/`)
- Migration `api/migrations/0055_subscriptions_referrals.sql`:
  - Entitlement fields (`plan`, `source`, `expires_at`, `trial`, `apple_orig_tx_id`, `stripe_customer_id`, `apple_sub`, `referral_code`, `referral_free_until`) + Founding 100 backfill.
  - `food_photo_usage` (3/day free limit resetting at midnight in member's local timezone).
  - `subscription_payments` (records referral payments and calculates 30% net creator commission during member's first 12 months).
- New routes in `api/worker.js` + `api/billing.mjs`:
  - `POST /api/auth/apple` (Apple JWKS RS256 verification + `apple_sub` + email linking)
  - `POST /api/billing/apple/verify` (ECDSA P-256 `x5c` JWS verification -> entitlement update)
  - `POST /api/billing/apple/notifications` (App Store Server Notifications V2 webhook)
  - `POST /api/billing/stripe/webhook` (disabled stub for future web checkout)
  - `POST /api/healthkit/sync` (normalizes samples/steps/workouts + dedups against Garmin/Strava within 5 min)
  - Feature flag `PAYWALL_ENABLED` is **OFF by default** so `app.milesetapp.com` behavior is untouched until enabled.

---

## 2. How to Open & Run on Mac (Xcode)

> **Environment note:** Build 1 & Build 2 were written on Windows where Xcode/macOS Simulator cannot execute. Run these steps on your Mac:

1. **Pull branch and sync assets:**
   ```bash
   git checkout gemini/ios-v2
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
   - Pick your Apple Developer **Team** and ensure **HealthKit** and **Sign in with Apple** capabilities show no warnings (`App.entitlements` is already linked).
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
   - Fill out using [docs/app-privacy-labels.md](docs/app-privacy-labels.md).
3. **App Store Server Notifications V2 (App Store Connect -> App Information):**
   - Production & Sandbox Server URL: `https://app.milesetapp.com/api/billing/apple/notifications` (Version 2 Notifications).
4. **Backend Migration & Secrets (when ready to launch):**
   - Apply D1 migration `0055_subscriptions_referrals.sql` (`cd api && npx wrangler d1 migrations apply hybrid --remote`).
   - Optionally set `APPLE_BUNDLE_ID=com.milesetapp.app` and `PAYWALL_ENABLED=1` in Cloudflare when flipping the paywall live.
5. **Seed App Review Demo Account:**
   ```bash
   APP_REVIEW_PASSWORD="your-strong-password" node tools/seed-app-review.mjs --remote
   ```
   Then paste the email/password and notes from [docs/app-review-notes.md](docs/app-review-notes.md) into App Store Connect.
6. **Simulator Screenshots for Verification:**
   Capture screenshots in Simulator of: Paywall modal, Settings -> Devices & apps (Apple Health Connect), Settings -> Delete Account confirmation, and Settings -> Notifications.

---

## 4. Test Commands (Cross-platform)
```bash
# Backend billing, JWS cryptography, referrals, Apple Sign In & HealthKit dedup tests:
cd api && node ../tests/billing.mjs

# Web & design tests (macOS / Linux):
node tests/design_guard.mjs
node tests/syntax_all.mjs
node tests/meta_pixel.mjs
node tests/ios_app.mjs
```
