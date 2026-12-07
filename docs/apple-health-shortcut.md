# "Apple Health to Mileset" Shortcut (v2): build guide

The server side is live once this PR ships: `POST /api/apple/sync` (api/worker.js `appleSync`, parsing in
api/apple_health.mjs, tests in tests/apple_v2.mjs). The Shortcut itself has to be built once on an iPhone and shared as
an iCloud link: Apple only imports signed Shortcuts, and only a device can sign and share one. When the link exists, put it
in `SHORTCUT2_URL` in index.html (one line, its own small PR). Until then the app keeps showing the current "Hybrid Health"
Shortcut's steps, so the screen only offers what works.

**Why the setup code isn't baked into the link:** an iCloud Shortcut link is one shared file, the same for every member,
so nothing per-member can live inside it. The closest thing, and what the app does: after "Add Shortcut", the member
taps **Connect** in Mileset, which opens the Shortcut with a one-time setup code as its input
(`shortcuts://run-shortcut?name=Apple%20Health%20to%20Mileset&input=text&text=msc_…`). The Shortcut trades the code for its own key on
that first run and keeps the key in a file, so the daily automation needs no input at all. Taps for the member: Add
Shortcut, Connect, Allow, then the automation card.

## What it sends

One JSON post per run to `https://hybrid-api.hybridapp.workers.dev/api/apple/sync`:

```json
{"key": "hk_…",            // or "code": "msc_…" on the first post of the first run
 "sleep":    [{"start": "2026-12-06T23:05:30-05:00", "end": "2026-12-07T01:12:00-05:00", "value": "Core", "source": "Apple Watch"}],
 "hrv":      [{"date": "2026-12-07T01:30:12-05:00", "value": "58 ms"}],
 "rhr":      [{"date": "2026-12-07T08:02:00-05:00", "value": "52 count/min"}],
 "workouts": [{"start": "…", "end": "…", "type": "Running", "duration": "45 min", "distance": "5.1 mi", "energy": "520 kcal"}]}
```

- Dates: **Format Date → ISO 8601, include time** (gives the phone's own offset, so time zones and DST are exact).
- History (Matthew, Dec 7: "as much data history as we can get"): the **first run** (it has Shortcut Input) sends the
  last **90 days** as three posts of 30 days each, newest first. Every later run sends the **last 7 days** in one post,
  so a missed day fixes itself. The server takes samples up to about a year old if a longer backfill is ever wanted.
- Shortcuts doesn't expose Apple's sample UUID, so the server makes a stable id from each sample's kind, times, value and
  source (a sample with a `uuid` field uses that instead). Re-sending anything is always safe.
- Answers: `{"ok": true, "message": "Synced 7 days and 2 workouts to Mileset.", "key": "hk_…" (first post only)}`.
  Problems come back as `{"error": "<plain words>"}` with a 401 (bad or expired setup code / unknown key), 400, 413 or 429.

## Build it (Shortcuts app, about 10 minutes)

Name: **Apple Health to Mileset**. Settings (ⓘ): Show in Share Sheet off; Receive **Text** input; if there's no input, **Continue**.

1. **Get File** from Shortcuts folder, path `Mileset/key.txt`, Error If Not Found **off** → variable `Key`.
2. **If** Shortcut Input **has any value** → set variable `Code` to Shortcut Input, `Chunks` to the list `0, 30, 60`.
   **Otherwise** → if `Key` has no value: **Show Alert** "Open Mileset, go to Apple Health and tap Connect." and **Stop**;
   else set `Chunks` to the list `0` and `Span` to `7`. (First run: `Span` = `30`.)
3. **Repeat with Each** item in `Chunks` (the item is days back from today):
   1. `To` = **Adjust Date** Current Date, subtract (Repeat Item) days. `From` = Adjust Date `To`, subtract `Span` days.
   2. **Find Health Samples**: Sleep Analysis, Start Date is between `From` and `To`, sort by Start Date.
      **Repeat with Each** sample: **Dictionary** {start: Format Date(Start Date, ISO 8601), end: Format Date(End Date,
      ISO 8601), value: Value, source: Source} → **Add to Variable** `Sleep`.
   3. Same for **Heart Rate Variability** → {date: ISO Start Date, value: Value} → `HRV`, and **Resting Heart Rate** → `RHR`.
   4. **Find Workouts** with Start Date between `From` and `To` → {start, end (ISO 8601), type: Type, duration: Duration,
      distance: Distance, energy: Active Energy} → `Workouts`.
   5. **Get Contents of URL**: the address above, Method **POST**, Request Body **JSON**: `key` = `Key` (or `code` = `Code`
      when `Key` has no value), `sleep` = `Sleep`, `hrv` = `HRV`, `rhr` = `RHR`, `workouts` = `Workouts`.
   6. **Get Dictionary Value** `key` from the result. **If** it has any value: **Save File** to `Mileset/key.txt`
      (overwrite on), set `Key` to it.
   7. **Get Dictionary Value** `ok`. If it isn't true: **Wait** 5 seconds and repeat step 5 once (safe: the server stores
      each sample once). If it still isn't true: **Show Notification** with the result's `error`, then **Stop**.
   8. Empty `Sleep`, `HRV`, `RHR`, `Workouts` for the next chunk (Set Variable to nothing).
4. **Show Notification** with the last result's `message` (members see "Synced 7 days to Mileset").

Share → **Copy iCloud Link**. Put that link in `SHORTCUT2_URL`.

## Test it on a staging account before sharing

1. Sign in to a test account in Mileset on the iPhone. Apple Health → Recovery → Add Shortcut → **Connect** → Allow.
2. The notification should say it synced up to 90 days; Mileset's Recovery tab shows last night; Apple Health on that
   screen shows "Connected, last synced just now".
3. Run it again from the Shortcuts app: "Synced 7 days", nothing doubled. Turn on the automation (Time of Day, Daily,
   Run Immediately) and check the next morning that "last synced" moved.
