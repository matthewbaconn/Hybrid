# Matthew's App Store Connect steps (Dec 12, 2026)

Do these once, on a computer, at appstoreconnect.apple.com → Apps → Mileset Training & Nutrition → the 1.0 version.
Each one takes a few minutes. Copy text from the files named; nothing here needs paying.

1. **Demo account.** Pick a password for the review account and keep it private. Then on your Mac:
   `cd ~/Desktop/Hybrid && git pull && APP_REVIEW_PASSWORD="your-password" node tools/seed-app-review.mjs --remote`
   In App Review Information, tick Sign-in required, enter `reviewer@milesetapp.com` and that password.
2. **Review notes.** In App Review Information → Notes, paste the "What Mileset Does", "How to Test Key Flows" and
   "Notes for this review" parts of `docs/review-notes.md`.
3. **Subscriptions.** Monetization → Subscriptions → Mileset group: check Monthly ($12.99) and Yearly ($79.99) each
   have a 7-day free trial, a review screenshot (from `ios/store/subscription-review/`) and say Ready to Submit.
   Then on the 1.0 version page, under In-App Purchases and Subscriptions, add both.
4. **App Privacy.** App Privacy → Edit: answer as written in `docs/app-privacy-labels.md`.
5. **Age rating.** Answer the questions honestly; the app is for 18 and older.
6. **Links.** Privacy Policy URL `https://milesetapp.com/privacy`, Support URL `https://milesetapp.com/support`,
   Marketing URL `https://milesetapp.com`.
7. **Description.** Paste from `store-assets/listing.md` (updated Dec 12: the paid plan line now says 30 meal photos a day).
8. **Manual release.** Version Release → "Manually release this version". This keeps launch day yours: Jan 1.
9. **Submit.** Pick the newest build, Add for Review, Submit. Aim for Dec 16, Dec 18 at the latest.
