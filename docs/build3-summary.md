# Mileset Build 3 — Launch Readiness Summary

**Branch:** `gemini/ios-v3` (cut from `gemini/ios-v2`)  
**Status:** Ready for Matthew's review, Mac/Xcode simulator verification, and secret configuration. Nothing has been merged or deployed.

---

## 1. What Was Built & Verified

### Section 1 & 2: Legal & Support Pages (Live on Merge)
- **Privacy Policy ([privacy.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/privacy.html)):** Updated `"Last updated: December 9, 2026"` with dedicated direct anchors (`/privacy#apple-health`, `#garmin`, `#strava`, `#whoop`, `#oura`, `#wahoo`, `#polar`, `#suunto`, `#ai`, `#meta`, `#providers`, `#retention`, `#children`, `#contact`). Covers WHOOP developer requirements, HealthKit rules vs iPhone Shortcut, AI explicit consent with Anthropic, Meta Pixel/CAPI (website only, never in iOS app), Resend, Stripe/Apple payments, Cloudflare, account deletion, under-13 prohibition, US jurisdiction, and `hello@milesetapp.com`.
- **Terms of Use ([home/terms.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/home/terms.html) & [index.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/index.html)):** Added auto-renewal disclosures (\$12.99/mo, \$79.99/yr, 7-day free trial), Apple Settings & Stripe cancel instructions, Founding 100 free-for-life terms, creator referral first-month-free terms, and medical/nutrition health disclaimer.
- **Support Page ([home/support.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/home/support.html)):** Created `/support` FAQ (Apple Health, Garmin, WHOOP, Oura, Wahoo, Polar, Strava waitlist, food photos, subscriptions, restoring purchases, canceling, deleting account, contact email), added to [home/sitemap.xml](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/home/sitemap.xml) and `SITE_PAGES` in [api/visits.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/visits.mjs).

### Section 3: AI Consent Audit & Safeguards
- Audited every call site reaching Anthropic across `api/worker.js` and `index.html`.
- Added `"apple"` to `NO_AI` in [api/devices.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/devices.mjs), updated `sleepPick` in [api/worker.js](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/worker.js) to exclude `NO_AI` sources when `forAi = true`, added `AI_ASK_ALL` opt-in support in `aiState()`, and updated `mealsHtml()` in [index.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/index.html) when AI coach is off.
- Verified in [tests/stripe_and_ai.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tests/stripe_and_ai.mjs).

### Section 4: Web Subscriptions with Stripe (Behind `PAYWALL_ENABLED`, Default OFF)
- Implemented `verifyStripeSignature()` (HMAC-SHA256 + timestamp check) & `stripePost()` in [api/billing.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/billing.mjs).
- Implemented `POST /api/billing/stripe/checkout`, `POST /api/billing/stripe/portal`, and `POST /api/billing/stripe/webhook` in [api/worker.js](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/worker.js).
  - Handles `checkout.session.completed`, `customer.subscription.created/updated/deleted`, `invoice.paid`/`payment_succeeded`, `invoice.payment_failed`, and `charge.refunded`.
  - Uses env vars `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`.
  - Blocks Founding 100 members from checkout, sets `trial_end` to `referral_free_until` for referred members (7-day trial otherwise), and records commission rows in `subscription_payments`.
- Web Settings manages Stripe Checkout / Customer Portal; strictly hidden inside `isNativeIOS` (`index.html`).
- Verified in [tests/stripe_and_ai.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tests/stripe_and_ai.mjs) & [tests/billing.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tests/billing.mjs).

### Section 5: Website & Onboarding Fixes (Live on Merge except Banner Flag)
- **[home/index.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/home/index.html):** Hid empty `#ambassadors` & `#partners` sections (and their nav links) until `ambassadors.json`/`partners.json` are populated (alongside hidden `#quotes`), updated SEO/FAQ/hero copy to lead with food/nutrition tracking, and clarified Apple Health (native on iOS app, iPhone Shortcut on web) + Strava limited spots.
- **SEO Landing Pages (`home/*.html`) & App Onboarding ([index.html](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/index.html)):** Updated `onbGear()` & `healthHtml()` to show Garmin, Apple Health, WHOOP & Oura ahead of Strava and explicitly note Strava spots are limited right now; added plain Shortcut vs native iPhone app distinctions across landing pages.
- **Launch Banner (`IOS_LAUNCH_BANNER`, Default OFF):** Added conditional banner injection on `milesetapp.com/` in [api/worker.js](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/worker.js) (`Coming to the App Store in January`).

### Section 6: App Store Readiness & Apple Token Revocation
- Set `TARGETED_DEVICE_FAMILY = 1` (iPhone-only) in Debug & Release in [project.pbxproj](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/ios/App/App.xcodeproj/project.pbxproj).
- Confirmed `ITSAppUsesNonExemptEncryption = NO` and all plain-language usage strings in [Info.plist](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/ios/App/App/Info.plist).
- Added [0056_apple_refresh_token.sql](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/migrations/0056_apple_refresh_token.sql) (`apple_refresh_token`), `signAppleClientSecret()`, `exchangeAppleAuthCode()`, and `revokeAppleToken()` in [api/billing.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/api/billing.mjs); wired auth-code exchange in `POST /api/auth/apple` & REST revocation in `DELETE /api/account`.
- Added belt-and-suspenders `capacitor://` / `ios` CAPI guard in `POST /api/signup` + standalone `location.protocol === "capacitor:"` guard in `index.html`.
- Verified in [tests/ios_readiness.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tests/ios_readiness.mjs).

### Section 7 & 8: App Store Screenshots, 1024px Icon & Listing Copy
- Generated `store-assets/AppStoreIcon-1024.png` (exact 1024×1024 RGB PNG, `colorType = 2`, zero alpha transparency) and 12 framed screenshots (`6.9"` `1320x2868` + `6.7"` `1290x2796`) via [tools/store-screenshots.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tools/store-screenshots.mjs). Visually inspected rendered PNGs.
- Wrote storefront copy & metadata in [store-assets/listing.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/store-assets/listing.md) and updated [docs/app-review-notes.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/docs/app-review-notes.md).

### Section 9: Read-Only Garmin Workout Delivery Check
- Wrote [tools/garmin-delivery-check.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tools/garmin-delivery-check.mjs) (`SELECT`-only queries, anonymous counts & member numbers only — never names, emails, or IDs, defaulting to `--since=2026-12-09T15:38:04Z` when PR `#492` merged).

### Section 10: Launch-Risk Tests & Bugs Fixed
- Wrote [tests/launch_risks.mjs](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/tests/launch_risks.mjs) covering Instagram in-app browser signup, `?src=` persistence, password reset & login, offline cached plan (`Offline · saved plan`), `401` session expiration draft preservation, metric/imperial conversions, Garmin+Apple Health dedup, camera/AI failures, AI food estimate servings & editing, zero exercise calorie double-counting, rescheduling/race-date rebuilds, and light/dark onboarding.
- **Bugs discovered & fixed during Build 3:**
  1. Removed duplicate `referral_code` / `not_members` block inside `POST /api/signup` in `api/worker.js` carried over from Build 2 (`afterSignup()` already handles it cleanly; `tests/meta_pixel.mjs` now passes).
  2. Fixed nested `<button>` HTML inside the linked Apple Health row in `index.html` (`healthHtml()`) that caused the `Sync now` button to wrap onto a second line.
  3. Fixed `signedOut()` leaving an open `.back` modal backdrop in the DOM when a request inside a sheet hits HTTP `401` (which previously blocked tapping Log In), and added `hy-unsaved-draft` recovery so unsaved food/workout entries aren't lost across expired sessions.
  4. Added `0.5× / 1× / 1.5× / 2×` serving-size scaling controls to the AI meal estimate review sheet.
  5. Fixed empty CSS `[hidden]` override on `#ambassadors` and `#partners` grids in `home/index.html`.

---

## 2. What Was Skipped / Environment Limits
1. **Xcode Build, iPhone Simulator Run & Native Swift Compilation (`xcodebuild`):** Not run because development ran on Windows 11. Must be verified in Xcode on macOS (`npm run ios:sync && npm run ios:open`) before App Store archive/upload.
2. **Production Garmin Delivery Data Check (`--remote`):** `tools/garmin-delivery-check.mjs` was verified against local D1 (`0` connected Garmin members locally); run `node tools/garmin-delivery-check.mjs --remote` from a machine with Cloudflare Wrangler auth to inspect live production counts.
3. **Production Deployment, Secret Provisioning & Remote D1 Migrations:** Deliberately skipped per safety rules.

---

## 3. Required Env Vars & Manual Steps for Matthew
- **D1 Migrations (production):** `cd api && npx wrangler d1 migrations apply hybrid --remote` (`0055_subscriptions_referrals.sql`, `0056_apple_refresh_token.sql`).
- **Cloudflare Worker Secrets / Vars:**
  - Subscriptions & Webhooks: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY`
  - Sign in with Apple Token Revocation: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_SIGNIN_PRIVATE_KEY`, `APPLE_CLIENT_ID`, `APPLE_BUNDLE_ID=com.milesetapp.app`
  - Flags (keep OFF until Jan 1 launch / announcement): `PAYWALL_ENABLED=1`, `IOS_LAUNCH_BANNER=1`
- **App Store Connect:** Upload `store-assets/AppStoreIcon-1024.png` + `store-assets/screenshots/{6.9,6.7}/*.png`, paste copy from [store-assets/listing.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/store-assets/listing.md), configure subscription group `Mileset` (`mileset_monthly`, `mileset_yearly`), set App Store Server Notifications V2 URL, and seed demo account (`APP_REVIEW_PASSWORD=... node tools/seed-app-review.mjs --remote`).
