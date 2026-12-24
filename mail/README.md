Member update emails. The API checks `outbox.json` every 15 minutes and sends it once to every member
(except people who unsubscribed) after `send_after`. A new email needs a new `id`. Updates older than 7 days are ignored.

Optional fields:
- `"audience": "garmin"` sends only to members with Garmin connected (no copy to Matthew).
- `"requires": "ios_beta_url"` holds the email, unsent and unclaimed, until the TestFlight public link is saved in D1
  (`app_config`, key `ios_beta_url`, must look like `https://testflight.apple.com/join/XXXXXXXX`). Then it sends once
  with every `{ios_beta_url}` replaced by that link. An email that uses `{ios_beta_url}` without `requires` never sends.
- `"requires": "app_store"` holds the email, unsent and unclaimed, until Apple's public lookup lists Mileset as released in the
  App Store. It then sends once, between 9:00am and 7:59pm Eastern, on the next 15-minute check. Its time goes in
  `send_after_live`, not `send_after`, and it stops waiting 30 days after that. Any other `requires` value never sends.
- `"skip_domains": ["t.test"]` leaves out addresses at those domains (test accounts).

## Where the member emails live (Dec 23, 2026)
- Look: `api/mail_look.mjs` (cream page, white card, one red button, app pictures from `brand/email/`).
- Words: `api/member_mail.mjs` (welcome, first workout, no plan after a week, password reset, one-off update), `api/trial_mail.mjs`, `api/weekly_mail.mjs`.
- When each one sends: `api/worker.js`. Checks: `node tests/member_mail.mjs` (`PREVIEW=<dir>` saves each email as a page).
- In a one-off update, the subject is also the headline, and paragraphs that start `1. `, `2. ` show as numbered steps.
- How often anyone may be emailed: `api/mail_rules.mjs` (never two in a day, at most two in 7 days with Friday's, only the Friday
  email on Fridays). An update here waits a day if another email to everyone just went out, and the Friday email is dropped on a day
  an update went out, so January 1 sends one email, not two. Checks: `cd api && node ../tests/mail_rules.mjs`, `node ../tests/soft_mail.mjs`.
- Fridays that aren't the usual email (Quitter's Day challenge Jan 8, results Jan 15, each member's own month on the last Friday):
  `api/friday_specials.mjs`. Check: `cd api && node ../tests/friday_specials.mjs`.
- Race week: `api/race_mail.mjs`, `cd api && node ../tests/race_mail.mjs`. Member story: one row in `member_stories` for that Friday, with
  `said_yes` filled in only after the member's own yes. Never put a member's story or photo in this repo.
