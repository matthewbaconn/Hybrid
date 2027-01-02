# New logo: two checks for Build 13
Matthew, Dec 28, 2026: "Make sure you do a double check of everywhere and everything to make sure the logo is updated when we put build 13 in."
Whoever does the release does both, and reports anything still old. The rules: one colour, the M above MILESET and never beside it, only the word at the top of the app and website.

## 1. Before Build 13 goes to Apple
1. `node tools/logo_sweep.mjs ../vesper-relay` and `node tests/brand.mjs`. Both must end clean. History on purpose (old studies, sent email picture, old posts) is listed, not changed.
2. Look at each real place, light and dark, on the exact commit the iPhone build is made from: app icon, opening, launch screen, top bar, middle tab, welcome, sign-up, log-in, new look card, share pictures and stickers, printable plan, home and lock screen widget, website home and guides, browser icon, link previews, every kind of member email (top) and the bottom of Vesper's emails, HQ icon and menu, the 12 App Store pictures and the App Store icon. The app icon, launch screen, opening and widget are looked at on a real iPhone.
3. Set `SIZE_FROM` (plan.js) to the release day. `LOGO_FROM` (index.html) stays 2027-01-01, the day the web app got the new logo (#1024).

## 2. On release day, after everything is live
1. `node tools/logo_sweep.mjs --live` (a new picture can take a few minutes to replace the saved copy).
2. Install the vesper-relay half (it needs an `upgrade/` branch before Vesper can install it), then the TV board (`tv-board-logo/README.md` there).
3. Look at: the app from the App Store on a phone and as a Home Screen web app, milesetapp.com and one guide on a phone and a computer, a link pasted into a message, one real welcome email, the Friday email's test copy, one reply from Vesper, HQ's icon (remove it from the Home Screen and add it again), the TV.
4. Web app and iPhone app, both (Matthew, Dec 28: "make sure that the logos replace the web app and the iOS app when build 13 goes live"):
   - iPhone app: update from the App Store on a phone that has Build 12. The icon, launch screen and opening are new after the update. A phone that hasn't updated keeps the old ones.
   - Web app in a browser and from the Home Screen: close it, open it twice, and check the opening, top bar and middle tab are new.
   - Web app icon on an iPhone Home Screen: an icon saved before release day stays old until it's removed and added again. Check that a newly added one is new, and that the member can log in again with everything there.
   - Web app icon on an Android phone or a computer: Chrome keeps the old icon until the member opens its three-dot menu and accepts "Review app update". Check one that was installed before.
5. Ask Matthew for the accounts only he can change, and look at each: App Store Connect, Google sign-in (Google checks the app again), Stripe (page and receipts), Gmail picture, Instagram, Facebook, TikTok, Garmin, Strava, WHOOP, Oura. Pictures are ready in the project files, `launch/new-logo/accounts/`.

The middle tab's M and the word "Today" may change when Matthew picks from the tab bar options. They're one button in index.html (`tb-today`); update tests/brand.mjs with it.
