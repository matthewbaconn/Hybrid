# Mileset Build 4 Summary (Testing, Security, Review Readiness)

Branch: `gemini/ios-v4` (cut from Build 3 `gemini/ios-v3`, PR #512).
Goal: Validate end-to-end reliability, concurrency/load behavior, security hardening, server-enforced Free vs. Paid tiers behind `PAYWALL_ENABLED`, HQ comp tools, and App Store Review readiness prior to TestFlight & Jan 1 launch.

---

## What Was Done

### Section 1: Finish Build 3 Gaps
- Added Stripe refund handling (`charge.refunded`, `charge.refund.updated`, `refund.created`, `refund.updated`) via `recordSubscriptionRefund()` in `api/billing.mjs` & `api/worker.js`, recording proportional negative `amount_cents`, `net_cents`, and `commission_cents` in `subscription_payments` so creator commissions net cleanly on refunds.
- Updated Apple Notifications V2 `REFUND`/`REVOKE` to log negative refund entries via the same ledger path and respect `comp` accounts.
- Guarded Founding 100 and `comp` accounts against ever seeing paywalls or checkout on both iOS (`openPaywall`, `iosSubGroup`) and web (`webSubGroup`, `/api/billing/stripe/checkout`, `/api/billing/apple/verify`).
- Fixed `/strava-stand-in` 404 in `tests/apple_health.mjs` (`49` checks passing); documented Mac execution for Apple Health / `tests/health.sh` in [IOS-README.md](file:///C:/Users/No%20Name/.gemini/antigravity/scratch/Hybrid/IOS-README.md).

### Section 2: HQ "Give Free Access" (`comp`)
- Created `api/migrations/0057_comp_and_limits.sql` (`comp_note`, `comp_by`, `comp_at`, `comp_log` audit table).
- Added owner-only `GET /api/admin/comp`, `POST /api/admin/comp` (`lifetime` or future `until` date + note), and `DELETE /api/admin/comp/:id` (restores `founding` tier if Founding 100, else free; logs `remove` to `comp_log`).
- Added UI controls in both HQ (`hq/ui.js` `vMembers`) and app owner `Members` panel (`index.html`).
- Verified with new `tests/comp_access.mjs`.

### Section 2b: Server-Enforced Free vs. Paid Limits (`PAYWALL_ENABLED` OFF by default)
- Updated `api/billing.mjs` & `api/worker.js` to enforce Dec 10 limits ONLY when `PAYWALL_ENABLED=1`:
  - **Free:** 1 food photo/day, 3 coach questions/week (`coach_weekly_usage`), 30-day history cutoff in `/api/me`, 1 active device connection (`connectedDevicesFor()` pauses additional devices on downgrade without deleting links and resumes on upgrade), fixed plan (`auto_adjust: false`), base calorie targets (`dynamic_fuel: false`), locked Meal Prep, Race Search, and Garmin Watch workout push.
  - **Mileset (Paid / Trial / Founding 100 / Comped / Active Referral):** All features unlocked, all devices active, up to 30 food photo reads/day, full history.
- Updated `index.html` to keep locked features visible with compact `"Mileset"` lock banners and platform-correct Upgrade buttons (StoreKit on iOS; Stripe Checkout modal on web, never Stripe inside iOS).
- Verified with new `tests/plan_limits.mjs` across all 6 member tiers + `PAYWALL_ENABLED=0`.

### Section 3: Every Pathway End-to-End (`tests/e2e_pathways.mjs` & `docs/pathway-report.md`)
- Built Playwright + local `node:sqlite` D1 + fake email outbox E2E suite testing 10 core web & iOS WebView (`375x667`, `440x956`, `390x844`) pathways (**10/10 passing**).
- Fixed 3 real bugs caught by the sweep: `/c/<code>` `<head>` path normalization so relative scripts don't 404, in-app Terms sheet inside web upgrade modal, and `signedTransaction || signedTransactionInfo` in `restoreSubscriptions()`.

### Section 4: Local 100-User Load Test (`tools/load-test.mjs` & `docs/load-test-report.md`)
- Simulated 10 rounds × 100 concurrent sign-ups + meal logs + `/api/me` loads (3,000 requests), 100 concurrent single-IP event sign-ups, 100 concurrent sign-ins, 100 concurrent mocked food photos, and 10-way duplicate email race against throwaway temp SQLite DB & fake email sink.
- Fixed two real scalability/race issues: duplicate-email `UNIQUE constraint` crash (`500` -> `409`) across all auth create paths, and shared-IP NAT rate limiting on `/api/signup` & `/api/login` (`10/100` -> `100/100` passing).

### Section 5: Security Hardening (`tests/security_deep.mjs` & `docs/security-report.md`)
- Added `api/migrations/0058_webhook_events.sql` + `recordWebhookOnce()` rejecting replayed Apple & Stripe webhook events (`409`).
- Enforced strict image MIME, base64 syntax, and magic-byte header validation on `POST /api/food/analyze`.
- Added IP rate throttle on `/c/<code>` creator routes (`120/min` via `APPLE_LIMITER`).
- Verified `npm audit --omit=dev` has 0 vulnerabilities in root & `api/` (1 dev-only `tar` advisory in `@capacitor/cli` documented).

### Section 6: App Review Readiness (`tests/app_review_checks.mjs`)
- Created `docs/review-notes.md` (with native feature inventory, Dec 10 limits, and demo credential placeholders only), `docs/app-privacy-answers.md`, updated `docs/app-review-notes.md`, and generated `1320×2868` subscription review screenshots in `ios/store/subscription-review/mileset-monthly.png` and `mileset-yearly.png`.

### Section 7: Review Guide & Handoff
- Created `docs/build4-review-for-claude.md`, `docs/build4-summary.md`, updated `IOS-README.md`, synced Capacitor `www/` (`npm run ios:sync`), and ran the full runnable test suite.

---

## Skipped / Requires macOS or Live Credentials by Matthew
1. **Xcode build & iOS Simulator run:** Windows host cannot invoke `xcodebuild` or `xcrun simctl`; must be compiled & sanity-tested in Xcode on Mac.
2. **`tests/health.sh`:** Bash + remote D1/Strava smoke test (`--remote`, GNU `date -d`, live API secrets) skipped on Windows; commands for Mac/CI are documented in `IOS-README.md`.
3. **Production D1 migrations (`0055`–`0058`), Cloudflare secrets, App Store Connect setup, and seeding `APP_REVIEW_PASSWORD`:** Intentionally left to Matthew per safety rules (zero deployments or prod DB touches performed).
