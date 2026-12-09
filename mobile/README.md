# Mileset for iOS

The app packages the repository's HTML, scripts, styles, fonts and images inside Capacitor. The default API is the same Cloudflare Worker as the web app. The iOS project uses Swift Package Manager.

## Run on a Mac

Install Xcode 26 or later and Node.js 22 or later. From the repository root, run

```sh
git fetch origin dot/ios-v1
git switch dot/ios-v1
cd mobile
npm ci
npm run sync
npx cap open ios
```

Select the **App** scheme and an iPhone simulator running iOS 16 or later. Press **⌘R**. For an iPhone, select your device and choose your Apple team under **App → Signing & Capabilities**. The initial bundle identifier is `com.milesetapp.mileset`. Run `npm run sync` again after editing web assets or native plugin dependencies.

## Test before a production release

The existing production Worker needs this branch's iOS origin and OAuth return handling before a production-backed device test. For a pre-merge test, run against a separate HTTPS test Worker with this branch's code, migrated test database and appropriate provider configuration. From `mobile`, set the endpoint for that build with

```sh
MILESET_API_ORIGIN=https://your-test-worker.workers.dev npm run sync
```

Run `npm run sync` without the override to restore the default endpoint. The web bundle stays on the device in either case.

- Create or log into a test account, quit and reopen the app, and check the same diary. Request a password reset in the app, follow the existing HTTPS email link in Safari, then return and sign in with the new password. For a staging test, the HTTPS reset page must use the same test Worker.
- Connect Garmin and Strava. Each provider opens in the system browser sheet and returns to the same Cloudflare HTTPS callback. The Worker consumes its existing OAuth state, then opens `mileset://oauth/` with the connection result. Check success, cancellation, and return while the app is closed. Verify the connection on the Devices screen.
- Open **Food → Add food → Photo**. On an iPhone, take a photo, deny camera access, and choose an existing photo. Cancel before consent and verify zero analysis requests. Send a photo, edit an item and its macros, then save and reopen the diary. Try an unreadable meal and a failed request, then use **Enter manually**.
- With the app signed out, check for zero Meta requests and no install prompt. In a test Worker with a mock Meta destination, check that a native signup with pixel metadata creates no server event. Compare a qualifying browser signup.

