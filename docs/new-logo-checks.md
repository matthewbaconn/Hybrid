# New logo: two checks for Build 13
Matthew, Dec 28, 2026: "Make sure you do a double check of everywhere and everything to make sure the logo is updated when we put build 13 in."
Whoever does the release does both, and reports anything still old. The rules: one colour, the M above MILESET and never beside it, only the word at the top of the app and website.

## 1. Before Build 13 goes to Apple
1. `node tools/logo_sweep.mjs ../vesper-relay` and `node tests/brand.mjs`. Both must end clean. History on purpose (old studies, sent email picture, old posts) is listed, not changed.
2. Look at each real place, light and dark, on the exact commit the iPhone build is made from: app icon, opening, launch screen, top bar, middle tab, welcome, sign-up, log-in, new look card, share pictures and stickers, printable plan, home and lock screen widget, website home and guides, browser icon, link previews, every kind of member email (top) and the bottom of Vesper's emails, HQ icon and menu, the 12 App Store pictures and the App Store icon. The app icon, launch screen, opening and widget are looked at on a real iPhone.
3. Set `LOGO_FROM` (index.html) and `SIZE_FROM` (plan.js) to the release day.

## 2. On release day, after everything is live
1. `node tools/logo_sweep.mjs --live` (a new picture can take a few minutes to replace the saved copy).
2. Install the vesper-relay half (it needs an `upgrade/` branch before Vesper can install it), then the TV board (`tv-board-logo/README.md` there).
3. Look at: the app from the App Store on a phone and as a Home Screen web app, milesetapp.com and one guide on a phone and a computer, a link pasted into a message, one real welcome email, the Friday email's test copy, one reply from Vesper, HQ's icon (remove it from the Home Screen and add it again), the TV.
4. Ask Matthew for the accounts only he can change, and look at each: App Store Connect, Google sign-in (Google checks the app again), Stripe (page and receipts), Gmail picture, Instagram, Facebook, TikTok, Garmin, Strava, WHOOP, Oura. Pictures are ready in the project files, `launch/new-logo/accounts/`.

The middle tab's M and the word "Today" may change when Matthew picks from the tab bar options. They're one button in index.html (`tb-today`); update tests/brand.mjs with it.
