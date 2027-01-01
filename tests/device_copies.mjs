// One workout from two devices counts once (Dec 29, 2026): hideCopies in api/apple_health.mjs. Made-up workouts; the gaps between
// the copies are the size of the real ones (a WHOOP run 62 min on the watch and 84 on the strap).
// Run: node tests/device_copies.mjs   (also run from tests/plan_features.mjs, so the PR checks run it)
import {hideCopies} from "../api/apple_health.mjs";
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const W = (id, source, hm, minutes, mi, x = {}) => ({id, source, date: "2026-12-18", start_local: "2026-12-18T" + hm, minutes, type: "run", mi, ...x}), ids = (...r) => hideCopies(r).map(a => a.id).join();
t(ids(W("w", "whoop", "05:33", 84, 7.66), W("g", "garmin", "05:33", 62, 7.46)) === "g", "a WHOOP copy of a Garmin run is hidden, though it's longer");
t(ids(W("g", "garmin", "05:29", 31, 3.52), W("o", "oura", "05:29", 33, 3.2)) === "g", "an Oura copy with another distance is hidden");
t(ids(W("g", "garmin", "05:43", 76, 6.03), W("o", "oura", "05:40", 61, .01)) === "g", "so is one that started 3 minutes apart and has no real distance");
t(ids(W("w", "whoop", "16:37", 57, 1.2, {type: "swim"}), W("g", "garmin", "16:37", 39, 1.4, {type: "swim"})) === "g", "swims too");
t(ids(W("g", "garmin", "07:00", 40, 5), W("w", "whoop", "07:00", 45, 0), W("a", "apple", "07:01", 41, 5)) === "g", "three devices, one run");
t(ids(W("w", "whoop", "07:00", 40, 0), W("a", "apple", "07:00", 40, 5)) === "a", "without a Garmin copy, the one with the miles is shown");
t(ids(W("g", "garmin", "07:00", 40, 5), W("w", "whoop", "07:00", 45, 5, {rpe: 7})) === "w", "the copy the member wrote on is shown");
t(ids(W("g", "garmin", "07:00", 40, 0, {type: "lift"}), W("o", "oura", "07:01", 42, 0, {type: "other"})) === "g", "a ring's plain workout beside the watch's strength is one");
// what must stay
t(ids(W("g1", "garmin", "06:26", 11, 1.26), W("w", "whoop", "06:40", 59, 5.86), W("g2", "garmin", "06:40", 36, 5.74)) === "g1,g2", "a warm-up and a run back to back both stay; only the run's copy goes");
t(ids(W("g1", "garmin", "07:00", 20, 2), W("g2", "garmin", "07:02", 20, 2)) === "g1,g2", "two from one watch both stay");
t(ids(W("g", "garmin", "07:00", 30, 3), W("a", "apple", "07:31", 30, 3)) === "g,a", "two equal runs one after the other both stay");
t(ids(W("g", "garmin", "07:00", 30, 3), W("m", "manual", "07:00", 30, 3)) === "g,m", "one typed in by hand stays");
t(ids(W("g", "garmin", "07:00", 11, 1.2), W("w", "whoop", "07:00", 59, 6)) === "g,w", "much longer: both stay");
t(ids(W("g", "garmin", "07:00", 30, 0, {type: "lift"}), W("w", "whoop", "07:00", 30, 3)) === "g,w", "a run and a lift both stay");
t(ids(W("g", "garmin", "07:00", 4, .4), W("a", "apple", "07:03", 4, .4)) === "g,a", "very short ones both stay");
t(ids(W("g", "garmin", "07:00", 30, 3), {...W("w", "whoop", "07:00", 30, 3), start_local: null}) === "g,w", "no start time, nothing hidden");
// Jan 1, 2027: after a trip Apple Health's copies sit whole hours from the watch's (the phone's time zone when it synced)
const D = (d, a) => ({...a, date: d, start_local: d + a.start_local.slice(10)}), trip = [D("2026-12-25", W("a1", "apple", "04:37", 82, 0)), D("2026-12-25", W("g1", "garmin", "06:37", 82, 7.46)), D("2026-12-27", W("a2", "apple", "04:42", 23, 0, {type: "other"})), D("2026-12-27", W("w2", "whoop", "06:42", 23, 0, {type: "other"}))];
t(ids(...trip) === "g1,w2", "two workouts the same 2 hours apart after a trip count once each; the watch's own time is shown");
t(ids(D("2026-12-20", W("a1", "apple", "19:52", 54, 11.64)), D("2026-12-21", W("g1", "garmin", "06:52", 54, 11.64)), D("2026-12-22", W("a2", "apple", "06:35", 79, 6.96)), D("2026-12-22", W("g2", "garmin", "17:35", 79, 6.96))) === "g1,g2", "11 hours apart, across midnight too");
t(ids(trip[0], trip[1], {...trip[2], rpe: 6}, trip[3]) === "g1,a2", "the copy the member wrote on is the one shown");
t(ids(trip[0], trip[1]) === "a1,g1", "one such pair alone could be two workouts: both stay");
t(ids(trip[0], trip[1], D("2027-01-05", trip[2]), D("2027-01-05", trip[3])) === "a1,g1,a2,w2", "two such pairs far apart in time: all stay");
t(ids(trip[0], {...trip[1], start_local: "2026-12-25T06:44"}, trip[2], {...trip[3], start_local: "2026-12-27T06:49"}) === "a1,g1,a2,w2", "a gap that isn't whole half hours: all stay");
t(ids({...trip[0], mi: 5}, trip[1], trip[2], {...trip[3], minutes: 30}) === "a1,g1,a2,w2", "another distance or length: all stay");
t(ids(trip[0], {...trip[1], source: "manual"}, trip[2], {...trip[3], source: "manual"}) === "a1,g1,a2,w2", "typed in by hand: all stay");
{ const r = [W("w", "whoop", "05:33", 84, 7.66), W("g", "garmin", "05:33", 62, 7.46)], was = JSON.stringify(r); hideCopies(r); t(JSON.stringify(r) === was, "the rows themselves aren't changed"); }
console.log(bad ? bad + " failed" : "all passed"); if (bad) process.exit(1);
