// HQ's "What's broken" (Dec 23, Matthew: "Fix the list"): only what is broken now. hq/home.js runs here on made-up data; no
// browser, network or database. Run by tests/hq_signup_alert.mjs in the HQ check, or on its own: node tests/hq_broken.mjs
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {worksAgain} from "../api/hq_state.mjs";

let bad = 0;
const t = (c, m) => { console.log((c ? "ok " : "::error::") + m); if (!c) bad++; };
const now = Date.parse("2026-12-23T20:00:00Z"), ago = h => new Date(now - h * 3600e3).toISOString();

t(worksAgain("push", 1, {last_fail: ago(16), ok_since: 30}, now) === true, "one failure, worked since: works again");
t(worksAgain("push", 1, {last_fail: ago(1), ok_since: 0}, now) === false, "one failure and nothing since: still listed");
t(worksAgain("garmin_workout", 53, {last_fail: ago(11), ok_since: 6}, now) === true, "a burst that ended hours ago: works again");
t(worksAgain("garmin_workout", 53, {last_fail: ago(1), ok_since: 9}, now) === false && worksAgain("health_import", 9, {last_fail: ago(5), ok_since: 2}, now) === false,
  "many failures, too recent or too few good runs since: still listed");
t(worksAgain("welcome_mail", 1, {last_fail: ago(20), ok_since: 9}, now) === false, "a member email that failed stays listed all day");
t(worksAgain("x", 0, null, now) === null && worksAgain("x", 2, null, now) === null, "nothing failed, or unknown: no claim");

const HQ = {S: {}, plain: s => String(s || ""), money: n => "$" + n, keyStr: () => "k", ROLE: {}, when: () => "then", ago: () => "1h ago", v2: {can: () => false}};
const ctx = {HQ, window: {HQ}, document: {addEventListener(){}, querySelector: () => null, querySelectorAll: () => []}, localStorage: {getItem: () => null, setItem(){}}, console, setTimeout, Date, addEventListener(){}};
runInNewContext(readFileSync(new URL("../hq/home.js", import.meta.url), "utf8"), ctx);
const inc = (id, state, title) => [id, "high", state, "engineering", "worker", title, "evidence", ago(9), "", "", 0, 0, "", ""];
const job = (kind, failed, working) => ({kind, ok: 5, failed, working});
const C = {M: {late: [], hs: {server: {events_24h: [job("push", 1, true), job("ai_coach", 1, false), job("health_import", 9, false), job("garmin_workout", 53, true),
  job("garmin_perms", 2, null), job("garmin_backfill_refused", 5, null), job("wahoo_sync", 2, undefined), job("emails", 0, null)]}}},
  incidents: [inc("email-unanswered", "open", "A customer email has no reply"), inc("fail-garmin_workout", "verifying", "Garmin workout is failing"), inc("fail-health_import", "open", "Health import is failing"),
    inc("old", "closed", "An old one")], desks: [], tasks: [], fails: [], ago: () => "1h ago", evKind: k => k};
const L = HQ.home.broken(C), names = L.map(x => x.title);
t(names.join() === "A customer email has no reply,Health import is failing,ai_coach,wahoo_sync", "listed once each: open incidents, a job whose last run failed, a job HQ can't tell about [" + names + "]");
t(/still being watched: Garmin workout is failing\./.test(HQ.home.watchLine(C)) && HQ.home.watchLine({incidents: []}) === "", "a fixed problem shows as one line under the list, not on it");
if (bad) process.exit(1);
