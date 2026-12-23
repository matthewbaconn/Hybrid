# App Review Notes — Mileset (iOS)

> Older copy. For Build 11 paste from `docs/review-notes.md`, which has the friends and clubs part.

## What Mileset Does
Mileset is a hybrid athlete training and nutrition app for people who combine running and strength training. It builds an adaptive weekly plan, tracks workouts and recovery, and adjusts daily calorie and macro targets based on actual training volume.

## Demo Account for App Review
- **Email:** `<APP_REVIEW_EMAIL>` (default seeded account: `reviewer@milesetapp.com`)
- **Password:** `<APP_REVIEW_PASSWORD>` *(provided directly in App Store Connect Notes when submitting — not stored in the source repository)*

The demo account already includes an active half-marathon hybrid plan, 5 logged workouts from the past 7 days, sleep/readiness check-ins, and sample food logs across yesterday and today.

## How to Test Apple Health (HealthKit)
1. Sign in with the demo account (or create a test account).
2. Note: Mileset **never** prompts for HealthKit permissions on app launch.
3. Open **Settings** (gear icon top right) -> **Devices and apps** -> **Apple Health** -> tap **Connect**.
4. Grant read access (Workouts, Distance, Heart Rate, Active Energy, Steps, Resting Heart Rate, HRV, Sleep) and workout write access when iOS presents the HealthKit sheet.
5. Tap **Sync now** to import HealthKit data and check off matching plan sessions.
6. To test **write-back**, open **Activities** or **Today -> Log workout**, log a manual workout, and tap **Save** on the *"Save workout to Apple Health?"* prompt.
7. To test **optional nutrition writes**, open **Settings -> Devices and apps -> Apple Health** and enable **Save logged meals to Apple Health** (requests dietary nutrition write permission separately).

## Subscriptions (In-App Purchase via StoreKit 2)
- Product group: **Mileset**
  - `mileset_monthly` — \$12.99 / month (7-day free trial)
  - `mileset_yearly` — \$79.99 / year (7-day free trial)
- **What stays free:** Fixed training plan, manual & device-synced workout logging, Strava, 1 more active connected device (Garmin/Apple Health/WHOOP/Oura/Polar/Wahoo), manual nutrition logging, barcode scanning, 1 AI meal photo estimate per day, 3 AI coach questions per week, and last 30 days of history.
- **What requires Mileset:** Auto-adjusting plan, dynamic training-day nutrition targets, all connected devices, up to 30 AI meal photo reads per day, up to 40 AI coach questions a day, Garmin watch workout push, race search & taper planning, weekly meal prep + grocery list, and full history.
- The paywall can be opened from **Settings -> Upgrade to Mileset**, after using the daily free meal photo estimate, on locked features, or after 3 weekly coach questions.
- No external web checkout or Stripe links are shown inside the iOS app.

## Founding 100 Members
The first 100 early members who created Mileset accounts before Jan 1, 2027 receive lifetime complimentary access ("Founding Member"), recognized directly via their account status from the server without requiring an in-app purchase or any external purchase prompt.

## Sign in with Apple & Account Deletion
- **Sign in with Apple** appears on the Sign Up and Log In screens (`Continue with Apple` / `Sign up with Apple`) and links automatically to matching email accounts. When signing up/signing in with Apple, the server exchanges the authorization code for an encrypted refresh token so it can call Apple's REST token revocation endpoint (`appleid.apple.com/auth/revoke`) upon account deletion.
- **Account Deletion** is in **Settings -> Account and profile -> Delete account**, displays a clear list of everything permanently deleted from our servers, includes a direct link to Apple Subscription Management if an Apple subscription is active, revokes any stored Apple Sign-In token, and permanently removes all user records upon confirmation.

## Privacy, Export Compliance & Device Targeting
- **Device family:** iPhone only (`TARGETED_DEVICE_FAMILY = 1`).
- **Export compliance:** `ITSAppUsesNonExemptEncryption = NO` (standard Apple HTTPS/TLS only).
- **Analytics & Ad Attribution:** Meta Pixel and Meta server-side Conversions API are completely disabled inside the iOS app. Mileset never tracks users across third-party apps or websites and does not display an ATT prompt.
- **Permission timing:** Camera, Photo Library, Apple Health, and Local Notifications permissions are requested only when the member explicitly taps the related feature.
- **Support URL:** `https://milesetapp.com/support` · **Privacy Policy:** `https://milesetapp.com/privacy` · **Terms of Use:** `https://milesetapp.com/terms`
