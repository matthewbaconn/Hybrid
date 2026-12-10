# Mileset Build 4 — Local 100-User Load Test Report

## Plain-English Summary

**Did it hold?** **Yes — after two targeted fixes.** Across **10 rounds of 100 simultaneous sign-ups + meal logs + Today loads (3,000 core requests total)**, **100 simultaneous sign-ins**, **100 simultaneous single-IP event sign-ups**, and a **10-way concurrent duplicate-email race**, the app recorded **zero HTTP 500 errors, zero database lock failures, zero duplicate user rows, and zero lost writes**.

**What we fixed during testing:**
1. **Shared-IP burst blocking on sign-up/sign-in (`90%` false 429s -> `0%`):** Previously, `POST /api/signup` and `POST /api/login` checked `LIMITER` (`10 req / 60s` in `api/wrangler.toml`) keyed by client IP up front, which blocked 90 out of 100 real people signing up together behind a single run-club, gym, race-expo, or campus NAT IP. Switched sign-up/sign-in IP burst checks to `APPLE_LIMITER` (`120 req / 60s` per IP) via `limitBurst()` while keeping strict `10 req / 60s` `LIMITER` enforcement per normalized email (`accountKey`) and on failed password attempts (`"auth:" + ip`).
2. **Duplicate-email race HTTP 500s (`90%` 500s -> `0%`, clean `409`):** Under 10 simultaneous sign-ups for the same email, all 10 requests passed `SELECT 1 FROM users WHERE email = ?` before the first `INSERT` committed, causing 9 uncaught `UNIQUE constraint failed: users.email` crashes. Wrapped user inserts across `/api/signup`, `/api/auth/google`, and `/api/auth/apple` so unique constraint collisions return HTTP `409` (or idempotent OAuth login) with zero 500s.
3. **Hot-path SQLite/D1 indexes (`api/migrations/0057_comp_and_limits.sql`):** Added `idx_sessions_user`, `idx_food_user_date`, and `idx_activities_user_date` so `/api/me` and auth queries stay indexed (`p50 = 110.1 ms` across 1,000 users).

**What is still risky / watch at launch:**
- **Global in-flight AI concurrency cap (`AI_INFLIGHT = 20`):** In `api/ai_guard.mjs`, concurrent Anthropic calls across ALL members are capped at 20 active leases (`p50` during test held at 20 `200` + 80 clean `429` `"One answer at a time"`). If >20 members upload meal photos within the same second (or Anthropic takes ~5–10s per photo), members beyond slot 20 will see a temporary retry message. This is intentional spend protection, so consider raising `AI_INFLIGHT` via Wrangler env var (no code deploy needed) if launch concurrency exceeds 20 simultaneous AI calls.
- **PBKDF2 CPU time on single Workers isolate:** 100k-iteration SHA-256 hashing takes ~1s across 100 queued local requests on one core; Cloudflare distributes across Workers isolates, and keeping `accountKey` + `limitBurst` active protects CPU budget against password-hash DoS.

---

## Test Environment & Safety
- **Script:** `tools/load-test.mjs`
- **Environment:** Local Cloudflare Worker (`worker.fetch`), throwaway temp SQLite DB in OS temp dir (`WAL` + `busy_timeout = 5000`, all `0001`–`0057` migrations applied), mocked Anthropic endpoint, and local HTTP fake Resend sink (`OUTBOX_URL` disabled). **Zero production DB, Wrangler deploy, or real emails touched.**

## Exact Measured Results (Post-Fix)

| Scenario | Requests | Succeeded (2xx) | HTTP 429 | HTTP 409 | HTTP 5xx | Error Rate | p50 (ms) | p95 (ms) | Max (ms) | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 10x100 Signups (distinct IPs) | 1,000 | 1,000 | 0 | 0 | 0 | 0.00% | 1099.9 | 1486.0 | 1937.6 | 100 concurrent x 10 rounds |
| 1,000 Meal Logs (`POST /api/food`) | 1,000 | 1,000 | 0 | 0 | 0 | 0.00% | 39.4 | 89.4 | 231.3 | Immediate post-signup writes |
| 1,000 Today Loads (`GET /api/me`) | 1,000 | 1,000 | 0 | 0 | 0 | 0.00% | 110.1 | 201.6 | 231.2 | Full hydration incl. limits |
| 100 Concurrent Signups (1 shared IP) | 100 | 100 | 0 | 0 | 0 | 0.00% | 1256.3 | 1277.6 | 1290.4 | Was **10/100** before fix |
| 100 Concurrent Sign-ins | 100 | 100 | 0 | 0 | 0 | 0.00% | 1050.5 | 1054.1 | 1054.6 | Distinct accounts |
| 100 Concurrent Photo Uploads (mock AI) | 100 | 20 | 80 | 0 | 0 | 80.00% | 57.0 | 83.8 | 85.4 | Expected `AI_INFLIGHT=20` guard |
| 10-way Duplicate Email Race | 10 | 1 | 0 | 9 | 0 | 90.00% | 83.2 | 122.5 | 122.5 | `dbRowCount = 1`; was **9x 500** before fix |

- **Fake emails captured (welcome + owner alerts):** 3,306 (0 real emails)
- **Mock AI calls executed:** 20 (capped safely by `api/ai_guard.mjs`)
