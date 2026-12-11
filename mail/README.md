Member update emails. The API checks `outbox.json` every 15 minutes and sends it once to every member
(except people who unsubscribed) after `send_after`. A new email needs a new `id`. Updates older than 7 days are ignored.

Optional fields:
- `"audience": "garmin"` sends only to members with Garmin connected (no copy to Matthew).
- `"requires": "ios_beta_url"` holds the email, unsent and unclaimed, until the TestFlight public link is saved in D1
  (`app_config`, key `ios_beta_url`, must look like `https://testflight.apple.com/join/XXXXXXXX`). Then it sends once
  with every `{ios_beta_url}` replaced by that link. An email that uses `{ios_beta_url}` without `requires` never sends.
- `"skip_domains": ["t.test"]` leaves out addresses at those domains (test accounts).
