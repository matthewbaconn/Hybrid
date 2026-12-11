# Mileset Build 4 — Security Review & Hardening Report

**Overall Verdict:** Hardened and ready for TestFlight / production launch behind feature flags. Every API member endpoint enforces bearer session authentication and `user_id` ownership scoping, admin/HQ routes require owner authorization or Ed25519/HMAC cryptographic proof, runtime dependencies have **0 known vulnerabilities**, and webhook/upload replay and spoofing gaps identified during this review are now closed with automated tests (`tests/security_deep.mjs`, `tests/security.mjs`, `tests/security_hardening.mjs`).

---

## Findings, Fixes & Remaining Risks (Ranked by Risk)

### High / Critical (Checked & Closed)
1. **Webhook Replay Within Tolerance Window (Fixed)**
   - **Finding:** `POST /api/billing/apple/notifications` and `POST /api/billing/stripe/webhook` verified JWS/HMAC signatures and Stripe's 5-minute timestamp window, but did not record processed event IDs/UUIDs (`notificationUUID` / `ev.id`), allowing valid signed webhooks to be replayed inside the tolerance window and potentially overwrite newer plan state.
   - **Fix:** Added migration `api/migrations/0060_webhook_events.sql` (`webhook_events` primary key table) and `recordWebhookOnce()` in `api/worker.js`, returning HTTP `409 Conflict` on replayed Stripe `ev.id` or Apple `notificationUUID`. Verified in `tests/security_deep.mjs`.
2. **Photo Upload MIME Coercion & Unvalidated Content (Fixed)**
   - **Finding:** `analyze()` (`POST /api/food/analyze`) previously fell back silently to `"image/jpeg"` when given disallowed `mediaType` strings (such as `"image/svg+xml"` or `"text/html"`) and did not validate base64 syntax or binary image magic headers.
   - **Fix:** Enforced explicit allowlist validation (`image/jpeg`, `image/png`, `image/webp`) returning `400` for disallowed MIME types, base64 syntax checking, max size (`413` above `MAX_IMAGE_B64`), and magic-byte header validation (JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`). Verified in `tests/security_deep.mjs`.
3. **Authentication & Duplicate-Signup Concurrency Race (Fixed in Section 4)**
   - **Finding:** Concurrent `POST /api/signup` calls with the same email threw uncaught SQLite `UNIQUE constraint failed: users.email` HTTP 500s.
   - **Fix:** Caught unique constraint collisions across email signup, Google sign-in, and Sign in with Apple to return HTTP `409` or perform safe idempotent link.

### Medium
4. **Creator Referral Link Rate Limiting (`GET /c/<code>`) (Fixed)**
   - **Finding:** Creator landing links (`/c/<code>`) proxied through `site()` had no dedicated IP rate throttle.
   - **Fix:** Applied `limitBurst(env, "creator-ip:" + ip)` (`120/min` per IP via `APPLE_LIMITER`) on `/c/<code>` requests in `site()`, throttling abuse while preserving shared-IP access (`tests/security_deep.mjs`).
5. **npm Dependency Audit (`node-tar` in devDependency CLI)**
   - **Finding:** `npm audit --omit=dev` reports **0 vulnerabilities** in root and **0 vulnerabilities** in `api/`. Full `npm audit` (including `devDependencies`) reports **1 high-severity advisory** in `node-tar <=8.0.1` pulled in strictly by build tool `@capacitor/cli@8.6.3` (`tar@7.5.24`), never bundled into `api/worker.js` or `www/`.
   - **Status / Left:** Documented as build-tool-only risk; do not run generic `npm audit fix` unpinned because npm proposes removing Playwright. Upgrade `@capacitor/cli` when Capacitor releases a `tar >=8.0.2` major/minor bump.

### Low / Verified Sound
6. **IDOR & Member Isolation (Verified)**
   - Every authenticated route scopes SQL queries strictly by `user.id` (`WHERE id = ? AND user_id = ?` across `food`, `activities`, `gear`, `reviews`, `checkins`, `weights`, `lift_logs`, `health_daily`, `crews` + `crew_members` join). Confirmed cross-account `DELETE`/`PUT` attempts cannot view, alter, or delete another user's records.
7. **Admin / HQ Authorization (Verified)**
   - `/api/admin/comp`, `/api/admin/members`, `/api/admin/funnel`, `/api/admin/applications`, `/api/admin/mail`, and `DELETE /api/report/:id` enforce `user.id === await ownerId(env)` (`403` for all other members). `/api/admin/welcome` requires Ed25519 signature + nonce replay table.
8. **Session & Apple Token Revocation + Account Deletion (Verified)**
   - `POST /api/logout` deletes active session token hash (`401` immediately after); expired sessions (`expires < now()`) return `401`.
   - `DELETE /api/account` revokes Apple `apple_refresh_token` via Apple's `/auth/revoke` REST endpoint (`revokeAppleToken`), deauthorizes Strava/Garmin/device OAuth tokens, purges all personal tables (including `comp_log` and `coach_weekly_usage`), disassociates accounting rows in `subscription_payments` (`user_id = NULL`), and deletes `users`.
9. **Secrets, Logs, & Security Headers (Verified)**
   - Client bundle (`index.html`, `www/`) contains zero secret keys (`sk_*`, `whsec_*`, API keys, PEM keys). Error responses return safe messages (`Something went wrong on our side. Try again.`) without stack traces or SQL leaks.
   - `pageHeaders()` (`api/security.mjs`) sets `Strict-Transport-Security: max-age=31536000`, `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy`.

---

## Automated Verification
- `tests/security_deep.mjs` — pass
- `tests/security.mjs` — pass
- `tests/billing.mjs` — pass
- `tests/stripe_and_ai.mjs` — pass
