# Full workout details (Dec 22, 2026)

Boss, Dec 22: "as for the metrics make sure cardiac drift stays for runs, lets add everything other apps are showing for every kind of activity".
Rule: a number shows only when the source sent it, or when it is plain maths on what the source sent. Anything missing is hidden.

"Now" is what a workout's own screen showed before this change. "Added" is what this change shows.
Sources for the other apps: Strava's help pages for runs, rides and pace; WHOOP's developer docs; Hevy's feature pages; TechRadar's 2023 Runna review;
the Endorphins App Store page. Strava's and Garmin's swim and strength screens weren't readable from here, so those rows lean on Hevy and on what
the sources can send. Garmin's field names come from a public Garmin data dictionary and are not yet confirmed on one of our own live payloads.
Runna and Endorphins publish little about their after-run screens.

## What each source can send

| Source | Sends |
| --- | --- |
| Garmin | Everything below except named lifts, single sets, training effect, pool length, sweat loss and ground contact |
| Strava (also COROS, Polar, Suunto, Wahoo, Zwift) | Route, laps, heart rate, cadence, real power, speed, climb, Relative Effort. Read when the owner opens the workout, never stored by this feature, never sent to AI |
| Apple Health (iPhone app) | Route, heart rate, climb, pool length, device. We don't read cadence or power yet |
| WHOOP | Strain, average and highest heart rate, time in WHOOP's zones, distance, climb, calories |
| Oura | Type, time, distance, calories, intensity word. No heart rate |
| Mileset phone run | Route, pace, climb |
| Logged by hand | What the member typed |

## Runs

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Distance, pace, time, splits, laps | All; splits from Garmin, Strava, Apple Watch, phone | Yes, splits only from Garmin and recent Strava | Splits for Apple Watch, phone and older Strava runs |
| Heart rate zones and chart | Garmin, Strava, Apple Watch | Average and highest | Chart, time in zones |
| Pace chart, best efforts, grade-adjusted pace | Any run with a route | Grade-adjusted pace | Chart, fastest 400 m to marathon, fastest moment |
| Elevation profile | Any run with height readings | Total climb | Chart, descent, highest and lowest point, climb by mile |
| Cadence, stride length | Garmin; Strava cadence | No | Yes |
| Moving and elapsed time | Garmin, Strava | One time | Both, when stops were 30 seconds or more |
| Matched runs | Our own history | Save screen only | Last three on the same route or distance |
| Cardiac drift | Laps with heart rate | Yes | Kept in plain view, and now on Apple Watch runs |

## Rides

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Distance, speed, time, climb | All | Yes | Splits every 1, 5 or 10 miles, highest speed |
| Speed, elevation, heart rate charts | Garmin, Strava, Apple Watch | Route colors | Charts and time in zones |
| Power, weighted power, work | A real power meter through Garmin or Strava | Route color only | Average, weighted, highest, W per kg, kJ, chart |
| Cadence | Garmin, Strava | No | Yes |
| Power curve and power zones | Zones need the rider's FTP | No | No |

## Swims

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Distance in yards or metres, pace per 100 | All with a distance | Miles, no pace | Yes, also on the feed card |
| Laps or splits | Garmin, Strava, open water routes | Lap bars | Open water splits per 100, 200 or 500 |
| Lengths, stroke rate | Garmin | No | Yes |
| Pool length | Apple Health | No | Yes |
| SWOLF, stroke type | Not sent | No | No |

## Strength

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Exercises, sets, reps, weight | The member's Mileset log | Feed card and save screen | Every lift, on the workout |
| Volume, records, estimated 1-rep max | The log | Feed card and save screen, no 1-rep max | On the workout, with the change since last time |
| Heart rate chart and zones | Garmin, Strava, Apple Watch | Average | Chart and time in zones |
| Each set on its own row | We store one row per exercise | No | No |

## HYROX

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Each run and station with time and heart rate | Garmin or Strava laps | No | Yes. Stations are named only for a full race's 16 laps; anything else is plain laps |
| Running and station totals | The same laps | No | Yes |

## Walks, circuits and everything else

| Others show | Our sources | Now | Added |
| --- | --- | --- | --- |
| Time, distance, pace, climb, heart rate | All that send them | Yes, no pace on walks | Pace on walks and hikes, mile splits, charts, time in zones |
| Strain or intensity | WHOOP strain and zones, Oura intensity | No | Yes |

## Where it lives

- `api/act_stats.mjs` turns each source into one small object, `activities.stats` (migration 0073). Strava's is never written.
- `GET /api/activity/<id>/track` returns `{track, stats, laps}` to the owner only. The coach's queries never read `stats`.
- `HP.trackSplits`, `trackBest`, `trackClimb`, `zoneSecs` (plan.js) do the maths. `adxTop`, `adxMain`, `adxMore` (index.html) draw it.
- Older Garmin and WHOOP workouts don't get the new numbers unless the source sends them again.
- Tests: `tests/workout_details.mjs`, `tests/act_stats_api.mjs`. The iPhone reader (`heartLine` in MilesetHealthKitPlugin.swift) has not been compiled yet.
