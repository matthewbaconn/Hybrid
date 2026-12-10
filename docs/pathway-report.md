# Mileset Build 4 — End-to-End Pathway Report

Generated: 2026-12-10T21:09:33.612Z · Environment: Local `node:sqlite` D1 + Playwright Chromium (`PAYWALL_ENABLED=1`, fake Resend, zero prod writes)

Summary: **10 / 10 pathway suites passed**.

Also backed by standalone regression suites covering Founding 100, Comped (`tests/comp_access.mjs`), Trial/Paid/Referral/Plan Limits (`tests/plan_limits.mjs`), Stripe Checkout/Webhook/Refunds (`tests/stripe_and_ai.mjs`), and App Store JWS/Notifications/Revocation (`tests/billing.mjs`).

## Bugs Found & Fixed During E2E Sweeps
- Fixed `/c/<code>` relative script/asset resolution bug in `index.html` `<head>` (capturing `hp-ref-code` and normalizing `location.pathname` to `/` before `units.js`/`plan.js` load so `/c/<code>` never stalls on the splash screen).
- Fixed web upgrade modal Terms link in `index.html` (`openWebUpgrade`) from `terms.html` (missing on `app.milesetapp.com`) to in-app `data-act="doc" data-k="terms"`.
- Accepted both `signedTransaction` and `signedTransactionInfo` in `restoreSubscriptions()`.

| Pathway | Result | Notes |
|---|---|---|
| `P1-signup-onboarding`: Email signup & no-device onboarding in web UI | PASS | PASS |
| `P2-plan-actions`: Daily plan, check-off workout, skip/rebuild week | PASS | PASS |
| `P3-strava-waitlist-onboarding`: Devices settings prioritize Garmin/WHOOP/Oura & Strava waitlist works | PASS | PASS |
| `P4-food-consent-manual-limit`: Food manual add/edit/delete, AI consent 'no' respected, & 1 photo/day limit | PASS | PASS |
| `P5-auth-reset-delete`: Logout, forgot password email captured, login, and delete account | PASS | PASS |
| `P6-offline-handling`: Offline / network loss renders cached plan, never blank screen | PASS | PASS |
| `P7-public-pages-links`: Privacy (#whoop), Terms, and Support pages load cleanly | PASS | PASS |
| `P8-ios-apple-signin-creator-link`: iOS SE WebView Sign in with Apple + Creator /c/<code> 30-day link | PASS | PASS |
| `P9-ios-healthkit-and-storekit-restore`: iOS 16 Pro Max Apple Health connect, StoreKit monthly/yearly & restore, no Stripe leaks | PASS | PASS |
| `P10-subscription-lifecycle-matrix`: Founding 100, Comped, Trial, Monthly, Yearly, Expired & Refunded states | PASS | PASS |
