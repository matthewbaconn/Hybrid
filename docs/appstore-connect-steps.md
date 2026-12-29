# Build 11: App Store Connect steps (Dec 22, 2026)

Checked against Apple's guidelines as of Oct 16, 2026. Do these on a computer at appstoreconnect.apple.com -> Apps ->
Mileset, only once Build 11's server is live and the build is uploaded. Nothing here costs money.

1. **Version.** Apple opens a new version only once 1.0 is Ready for Distribution. While 1.0 (Build 7) is in review, don't
   press +: let Apple finish, or remove it from review and swap the build. Once 1.0 is Ready for Distribution, press + and
   make version 1.1. The build must then say 1.1 too: tell Claude before the iPhone build is made.
2. **Reviewer account.** On your Mac, with a password you pick and keep private:
   `cd ~/Desktop/Hybrid && git pull && APP_REVIEW_PASSWORD="your-password" node tools/seed-app-review.mjs --remote`
   It adds made-up friends and a club to the review account only. Put the demo account's email (the live one is a
   Gmail +review address, not `reviewer@milesetapp.com`; the script needs it as `--email=`) and the password under
   App Review Information -> Sign-in required, then sign in with exactly those on a phone: Settings must show "Upgrade to Mileset Pro".
3. **Notes.** Paste the block under "Paste this into App Store Connect" from `docs/review-notes.md` and nothing else: the box holds about 4,000 characters.
4. **Age rating.** App Information -> Age Ratings -> Edit. User-Generated Content: Yes. Social Media: Yes. Messaging and
   Chat: Yes (friends can comment on each other's shared workouts). Health or Wellness Topics: Yes. Medical or Treatment Information:
   Infrequent (the app says when to rest or see a doctor). Everything violent, sexual, gambling or drugs: None. On the last page choose "Override to Higher Age Rating" and 18+.
5. **App Privacy.** Add Precise Location and Contacts, and check Photos, Name and Other User Content are ticked. Each one:
   App Functionality, linked to the person, not used for tracking. Full table: `docs/app-privacy-labels.md`.
6. **Medical device.** App Information -> App Compliance -> Regulated Medical Devices: No. Mileset isn't one.
7. **Page.** Upload the new screenshots and paste the description and What's New for this build.
8. **Subscriptions.** On the version page, under In-App Purchases and Subscriptions, both Monthly and Yearly are attached.
9. **Submit.** Pick Build 11, keep "Manually release this version", then Add for Review and Submit.
10. **After it's live.** Answer reports within 24 hours: Settings -> Help and support -> Reported problems. The app promises this.

---

# First submission, 1.0 (Dec 12, 2026, kept for reference)

Do these once, on a computer, at appstoreconnect.apple.com → Apps → Mileset Training & Nutrition → the 1.0 version.
Each one takes a few minutes. Copy text from the files named; nothing here needs paying.

1. **Demo account.** Pick a password for the review account and keep it private. Then on your Mac:
   `cd ~/Desktop/Hybrid && git pull && APP_REVIEW_PASSWORD="your-password" node tools/seed-app-review.mjs --remote`
   In App Review Information, tick Sign-in required, enter the demo account's own email (not `reviewer@milesetapp.com`) and that password.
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
