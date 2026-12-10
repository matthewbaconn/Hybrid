# Claude Merge Review Guide — Builds 2–4 (`gemini/ios-v1..gemini/ios-v4`)

Short, exact checklist for verifying safety before merging into `main`. All live-member paywalls and limits sit behind `PAYWALL_ENABLED` (default **OFF**).

---

## 1. Every Change to `index.html` Across Builds 2–4

| Build / Commit | Change in `index.html` | Flag / Gate | Impact on Existing Live Web Users (Flags OFF) |
|---|---|---|---|
| **Build 2** (`f5ed173`) | Native iOS StoreKit 2 paywall UI (`openPaywall`, `renderPaywall`, `buySubscription`, `restoreSubscriptions`, `manageAppleSubscriptions`) + HealthKit UI & prompt (`hkState`, `hkConnect`, `hkSyncNow`, `hkOffer`) + Sign in with Apple button (`appleAuthStart`) + Local Notifications toggles + Haptics (`haptic`) + Native Share Sheet (`shareRun`) + Offline cache banner + In-app Account Deletion (`openDeleteSheet`, `deleteAccountConfirmed`) | `isNativeIOS` + `ent.paywall` (`PAYWALL_ENABLED`) + Server `APPLE_CLIENT_ID` | **Zero change on live web.** All native buttons, plugins, and paywall sheets only activate when running inside Capacitor iOS (`isNativeIOS`) and/or when `PAYWALL_ENABLED=1`. |
| **Build 3** (`5ab7794`, `aee1dd0`, `e674007`) | Privacy link updates (`privacy.html`), Referral `/c/<code>` capture (`hp-ref-code`) + Founding 100 / Referral free month UI (`webSubGroup`, Stripe Checkout/Portal action handlers), Onboarding device order (Garmin/Apple Health/WHOOP/Oura before Strava limited note), Food AI estimate servings scaler (`0.5×–2×`) & recovery of unsaved food/workout draft on expired session | `ent.paywall` / `isNativeIOS` (except onboarding copy & draft recovery which are live) | Subscription / Stripe Checkout UI hidden while `PAYWALL_ENABLED` is OFF. Strava limited notice, onboarding order, and draft recovery go live on merge. |
| **Build 4 Sec 1–2** (`99dfd6c`) | Skip paywall/checkout UI for `ent.tier === "comp"` alongside `"founding"`, add owner-only HQ `"Give free access"` card in `membersHtml()` + click handlers (`compgrant`, `comprm`) | `isOwner` (for HQ card) + `ent.paywall` | Invisible to all members; visible only inside the owner's `Members` view. |
| **Build 4 Sec 2b** (`54edcfa`) | Store server-sent `planLimits` in `loadAccount()`; enforce Free vs Paid limits in UI (`fuelFor` base calories vs dynamic training calories, `fb()`/`paceSync()` fixed vs auto-adjusting plan, `mealsHtml` / `openRaceSearch` / Garmin `gsend` / `healthHtml` paused extra devices / `mywDoHtml` 30-day notice / 3-question weekly coach counter + `"Mileset"` lock & upgrade button (`openPaywall` on iOS, Stripe checkout modal on web)) | `planLimits.limited` (`PAYWALL_ENABLED` ON + `!ent.active`) | **Zero change while `PAYWALL_ENABLED` is OFF** (`planLimits.limited === false`, all limits unlimited/unlocked). |
| **Build 4 Sec 3** (`14fa8fe`, `e975c4f`) | Capture `/c/<code>` in `<head>` + `history.replaceState` to `/` so relative scripts (`units.js`, `plan.js`) don't 404; use in-app `doc` sheet for Terms in web upgrade dialog; accept `signedTransaction || signedTransactionInfo` in `restoreSubscriptions()` | Always active (bug fixes) | Fixes blank screen when visiting `/c/<code>` directly; fixes dead `terms.html` link on `app.milesetapp.com`. |

---

## 2. Database Migrations (`0055`–`0058`)

### `0055_subscriptions_referrals.sql`
- **Schema:** Adds `plan`, `source`, `expires_at`, `trial`, `apple_orig_tx_id`, `stripe_customer_id`, `apple_sub`, `referral_code`, `referral_free_until` to `users`; creates `food_photo_usage` (`(user_id, date)` PK) and `subscription_payments` (`tx_id` UNIQUE + user/referral indexes).
- **Founding 100 Backfill:**
  ```sql
  UPDATE users
  SET plan = 'founding', source = 'founding', expires_at = NULL, trial = 0
  WHERE plan IS NULL
    AND id IN (
      SELECT id FROM users
      WHERE email NOT LIKE '%@example.com'
        AND id NOT IN (SELECT user_id FROM not_members)
        AND created < '2027-01-01T05:00:00.000Z'
      ORDER BY created ASC
      LIMIT 100
    );
  ```
  - **How it picks the 100:** Orders non-test (`NOT LIKE '%@example.com'`), non-excluded (`NOT IN not_members`, which also excludes the owner) users created before Jan 1, 2027 EST by oldest `created ASC`, capped at `LIMIT 100`.
  - **What happens if run twice:** D1 tracks applied filenames in `d1_migrations`, so Wrangler runs `0055` once (`ALTER TABLE` cannot repeat). If the `UPDATE` statement itself is manually re-run, `WHERE plan IS NULL` ensures existing `founding`/`paid`/`comp` rows are untouched and selects only among the earliest 100 who still have `plan IS NULL` — idempotent and cannot over-grant >100 Founding slots unless someone deleted/corrupted existing `founding` rows.

### `0056_apple_refresh_token.sql`
- `ALTER TABLE users ADD COLUMN apple_refresh_token TEXT;` — additive column storing AES-GCM sealed Apple Sign-In refresh tokens for guideline-required revocation on `DELETE /api/account`.

### `0057_comp_and_limits.sql`
- Adds `comp_note`, `comp_by`, `comp_at` on `users`.
- Creates `comp_log` (audit log for owner grants/removals) and `coach_weekly_usage` (`(user_id, week_start)` PK for the 3/week free coach allowance).
- Creates non-blocking hot-path indexes: `idx_sessions_user`, `idx_food_user_date`, `idx_activities_user_date`.

### `0058_webhook_events.sql`
- Creates `webhook_events (id TEXT PRIMARY KEY, source TEXT NOT NULL, created TEXT NOT NULL)` + `idx_webhook_events_created` to reject replayed Apple V2 notifications (`notificationUUID`) and Stripe webhook events (`ev.id`).

---

## 3. Changes Live Immediately on Merge (Even With `PAYWALL_ENABLED` OFF)

1. **Public website & legal pages:** Rewritten `privacy.html` (all integrations incl. `#whoop`, `#wahoo`, `#apple-health`), `home/terms.html`, `home/support.html` (`/support`), homepage empty testimonial/ambassador/partner hiding, Strava waitlist/limited-spots copy, Apple Health native vs Shortcut clarification, food-first copy. *(The App Store banner stays OFF behind `IOS_LAUNCH_BANNER`.)*
2. **Creator link path fix (`/c/<code>`):** `<head>` script in `index.html` normalizes `/c/<code>` to `/` after saving `hp-ref-code`, fixing relative script loading (`units.js`/`plan.js`).
3. **Security & reliability fixes in `api/worker.js`:**
   - Concurrent duplicate-email signups catch `UNIQUE constraint failed: users.email` and return `409` (was `500`).
   - `/api/signup`, `/api/login`, and `/c/<code>` use `APPLE_LIMITER` (`120/min` per IP) alongside per-email `LIMITER` (`10/min`) so 100 real users behind a shared NAT IP aren't locked out.
   - `POST /api/food/analyze` validates allowed image MIME types (`jpeg`/`png`/`webp`), base64 syntax, and image magic bytes.
   - Webhook handlers record processed event IDs in `webhook_events` to block replays (`409`).
   - Owner-only HQ endpoints (`/api/admin/comp`) and UI (`hq/ui.js` & `index.html` owner `Members` view).
4. **Still completely OFF until `PAYWALL_ENABLED=1` is turned on:** Paywall screens, Stripe Checkout/Portal, photo daily cap (1 free / 30 paid), weekly coach cap (3/wk free), 30-day history cutoff, 1-device cap/pause, locked dynamic fuel/auto-adjust/meal prep/race search/Garmin workout push.
