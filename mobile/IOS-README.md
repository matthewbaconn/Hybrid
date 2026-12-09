# Mileset for iOS

## Run on a Mac

Install Xcode 26 or later and Node.js 22 or later. From the repo root run

```sh
git fetch origin dot/ios-v1
git switch dot/ios-v1
cd mobile
npm ci
npm run sync
npx cap open ios
```

Select the **App** scheme and an iPhone running iOS 16 or later. Press **⌘R**. For a physical iPhone, select your Apple team in **Signing & Capabilities** and enable HealthKit for `com.milesetapp.mileset`. Run `npm run sync` after changing web assets or plugins.

## What works

- The app bundles Mileset’s UI and uses the existing Cloudflare API. Password reset opens the HTTPS email link in Safari. Return to the app and sign in with the new password. Garmin and Strava return from the system browser to the app.
- **Food → Add food → Photo** opens the camera or Photos. Sending to AI requires a separate tap. Review and edit each estimate before saving, or enter it manually. Native iOS disables Meta signup tracking and install prompts.
- **Settings → Devices and apps → Import workouts** reads up to 30 days from Apple Health at your request. Matching completion marks stay on this iPhone. Clear them there or sign out. Runs, walks, rides, swims and strength workouts qualify. Same-day provider matches and ambiguous sessions are skipped.
- **Settings → Notifications** enables a generic local reminder at your chosen time on planned workout days. It starts off and schedules up to 30 days ahead when the app opens. The lock screen says “Mileset — Your reminder is ready.”

## Review before release

The production Worker needs this branch’s iOS CORS and OAuth handling. For pre-merge testing, point only the native build at a separate HTTPS test Worker with these changes, migrated D1, matching reset page and registered provider callbacks.

```sh
MILESET_API_ORIGIN=https://your-test-worker.workers.dev npm run sync
```

**Review account.** From `mobile/`, provide a 16–200 character password privately in `MILESET_REVIEW_PASSWORD`, then run `node setup-review.mjs /private/path/review.sql`. Apply the file with Wrangler’s `d1 execute <review-database> --file /private/path/review.sql` using the intended configuration and an explicit `--local` or `--remote`. Remove the private seed afterward. Reruns preserve the original password and sample data. Supply `mileset-apple-review@example.com` and the original password privately in App Store Connect. The account has a plan, two meals and two workouts.

**Matthew’s release checks.** Confirm the Apple team, bundle ID, signing and HealthKit entitlement. On an iPhone, verify camera and Photos permissions, AI estimation, real provider sign-in and return, reset-email delivery, Health access allowed/denied, and lock-screen reminder delivery. Confirm the review backend and its credentials before submission. PR checks and this draft do not deploy the app or Worker.

