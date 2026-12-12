# If Apple rejects Mileset: the backup plan (Dec 12, 2026)

Goal: answer any rejection within one working day and resubmit, so the Jan 1 launch holds even over the holidays.

## Timing
- Submit Dec 16 (Dec 18 at the latest). Reviews usually take 1 to 3 days, longer around Christmas.
- Manual release is on, so approval early is fine: nothing goes live until Matthew presses Release on Jan 1.
- Apple's holiday break (usually about Dec 22 to 27) can slow reviews. Anything submitted after a rejection should go
  in before Dec 21 where possible.

## When a rejection arrives
1. The rejection email lands in Matthew's Apple developer inbox and in App Store Connect, Resolution Center.
   Paste the message to Claude (main chat). Claude sorts it into one of the four cases below within the hour.
2. Never argue in the first reply. Fix, or explain in plain words with a screenshot, then resubmit.

| What Apple says | What we do | Who |
|---|---|---|
| Metadata only (screenshots, description, age rating, privacy answers) | Change it in App Store Connect and reply "Updated". No new upload. | Matthew clicks, Claude writes the words |
| Needs more info / can't log in / couldn't find a feature | Reply in Resolution Center with exact steps from docs/review-notes.md and the demo login. Check the demo account still signs in first. No new upload. | Claude writes, Matthew pastes |
| A server-side fix (paywall, login, data, AI) | Fix in the server and site. It's live in minutes, no new upload. Reply "Fixed on our server, please try again." | Claude ships (bug-fix rule) |
| A change inside the iPhone app | Fix, then a new upload with the next build number, then reply and resubmit. | Claude fixes, Matthew uploads |

## The likely ones and the ready answers
- **2.1 Can't test purchases:** the demo account has the paid plans switched on early; reply with Settings → Account
  and profile → Upgrade, and check the two subscriptions are attached to the version.
- **4.2 Looks like a website:** reply listing the native parts: Apple Health, Apple purchases, Sign in with Apple,
  reminders, haptics, share sheet, works offline.
- **3.1.1 Mentions outside payment:** search the iPhone app for "web", "Stripe" and "portal" and hide them on iPhone.
- **5.1.1 / 5.1.2 Privacy or AI data:** point to the permission screens that name Anthropic and the privacy policy
  section; adjust the App Privacy answers if Apple names a gap.
- **2.3 Screenshots or claims:** retake the named screenshot from the current build; remove any claim Apple names.
- **Guideline 1.4.1 health claims:** point to "estimates, not medical advice" labels and the health and safety page.

## If it's still not approved by Dec 30
The website keeps working and members keep their access. Move the Jan 1 switch email (it's scheduled) by one week,
using the single scheduled-email slot, and tell members the iPhone app is a few days late.
