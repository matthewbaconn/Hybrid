// The Friday member email, personal and light (Dec 11, 2026). Pure checks on api/weekly_mail.mjs with made-up members
// (no live data): each member's "Your week" box comes only from their own plan and workouts, a member with no plan gets
// the email without a box, the email has no button or banner and one link into the app, it keeps the unsubscribe link,
// and it goes from "Matthew at Mileset" at hello@milesetapp.com.
//   node tests/weekly_mail.mjs            (PREVIEW=dir also writes the two sample emails as .html files)
import "../plan.js";
import "../units.js";
import { weekCard, weeklyMail, WEEKLY_FROM } from "../api/weekly_mail.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
const HP = globalThis.HP; let bad = 0;
const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

const built = "2026-11-16", today = "2026-12-11";   // a Friday, almost four weeks in
const base = {weight: 165, days: [0, 1, 3, 4, 5, 6], longDay: 6, age: 31, sex: "f", heightIn: 66};
function member(profile, opt = {}){
  const plan = HP.buildPlan(profile, built), acts = [];
  for (let d = HP.addDays(today, -7); d < today; d = HP.addDays(d, 1)){
    const day = HP.dayOf(plan, d); if (!day) continue;
    day.sessions.forEach((s, i) => {
      if (opt.skip && i === 0 && HP.dow(d) === 1) return;   // missed Tuesday's first session
      const type = s.type === "lift" ? "lift" : s.type === "bike" ? "bike" : s.type === "swim" ? "swim" : s.mi ? "run" : "other";
      const min = s.min || HP.sessionMinutes(plan, s) || 45;
      // easy runs a bit fast when asked, so the plan's own "too fast" note shows up
      const mi = type === "run" ? s.mi : 0, minutes = opt.hotEasy && s.type === "easy" ? Math.round(mi * 8) : min;
      acts.push({id: d + i, source: "garmin", date: d, type, name: s.title, mi, minutes});
    });
  }
  return {plan, acts, weights: {}, eaten: {}, dev: {}, checkins: {}, name: profile.name};
}
const sam = member({...base, name: "Sam", goal: "half", raceDate: "2027-03-07", weekly: 20, longest: 8, prDist: "none", easyPace: 600, lifts: 2, liftExp: "Some"}, {hotEasy: true});
const jordan = member({...base, name: "Jordan", sex: "m", goal: "everyday", bodyGoal: "lose", goalWeight: 175, fitLevel: "some", cardio: "walk", lifts: 3, liftExp: "Some"}, {skip: true});
const fresh = {plan: HP.buildPlan({...base, goal: "half", raceDate: "2027-05-02", weekly: 10, longest: 4, prDist: "none", easyPace: 660, lifts: 0, start: "2027-01-04"}, "2027-01-04"), acts: [], weights: {}, eaten: {}, dev: {}, checkins: {}};
fresh.plan.profile.startOn = "2027-01-04";   // a member who picked "start Jan 4"

const cs = weekCard(sam, today, "imperial"), cj = weekCard(jordan, today, "imperial");
console.log("     Sam:    " + JSON.stringify(cs) + "\n     Jordan: " + JSON.stringify(cj));
t(cs && /^[\d.]+ of [\d.]+ mi/.test(cs.last), "runner: last 7 days in miles from their own workouts (" + (cs && cs.last) + ")");
t(cs && /^(Today|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday): /.test(cs.next || ""), "runner: next key session with its day (" + (cs && cs.next) + ")");
t(cs && typeof cs.tip === "string" && cs.tip.length > 10, "runner: one coach's note from the plan (" + (cs && cs.tip) + ")");
t(cj && /^\d+ of \d+ sessions/.test(cj.last), "sessions plan: counted in sessions, a missed one shows (" + (cj && cj.last) + ")");
t(cj && /^(Today|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday): /.test(cj.next || "") && cj.tip, "plan without workouts or long runs: next session and its reason (" + (cj && cj.next) + ")");
t(weekCard(null, today, "imperial") === null && weekCard({}, today, "imperial") === null, "no plan: no box");
t(weekCard(fresh, today, "imperial") === null, "plan not started yet: no box");
const cm = weekCard(sam, today, "metric");
t(cm && / km/.test(cm.last) && !/ mi\b/.test(cm.last), "metric member: km (" + (cm && cm.last) + ")");

const body = "Hey Sam,\n\nNew in Mileset this week:\n\nYour own workouts, with progress. Open More, then My workouts.\n\nThanks for training with Mileset.\n\nMatthew\nMileset";
const U = "https://api.example/api/unsubscribe?u=1&s=x";
const m = weeklyMail({body, card: cs, unsub: U, addr: "1 Test St"});
const hrefs = (m.html.match(/href="[^"]+"/g) || []);
t(!/display:inline-block;background|<button|padding:12px 20px/.test(m.html), "no big button or banner");
t(hrefs.filter(h => !h.includes("unsubscribe")).length === 1, "one link into the app, besides unsubscribe (" + hrefs.length + " links)");
t(m.html.includes(U) && m.text.includes("Unsubscribe: " + U), "keeps the unsubscribe link (html and text)");
t(m.html.indexOf("Hey Sam,") < m.html.indexOf("YOUR WEEK") && m.html.indexOf("YOUR WEEK") < m.html.indexOf("New in Mileset"), "the box sits right under the greeting");
t((m.html.match(/<img/g) || []).length === 1 && /width="28"/.test(m.html), "one small logo, no other images");
t(m.text.includes("Last 7 days: " + cs.last) && m.text.startsWith("Hey Sam,"), "plain-text version carries the box too");
const n = weeklyMail({body, card: null, unsub: U});
t(!n.html.includes("YOUR WEEK") && n.html.includes("New in Mileset"), "no card: the email still goes, without the box");
const x = weeklyMail({body: "Hey <b>Sam</b>,\n\nHi", card: {last: "<script>", next: null, tip: null}, unsub: U});
t(!/<script>|<b>/.test(x.html), "member text is escaped");
t(WEEKLY_FROM === "Matthew at Mileset <hello@milesetapp.com>", "sent from Matthew at Mileset, still hello@milesetapp.com");

if (process.env.PREVIEW){
  mkdirSync(process.env.PREVIEW, {recursive: true});
  const page = (who, mm) => '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + who + '</title><body style="margin:0;background:#fff">' +
    '<div style="font:13px -apple-system,sans-serif;color:#555;max-width:560px;margin:0 auto;padding:12px 20px;border-bottom:1px solid #eee"><b>Matthew at Mileset</b> &lt;hello@milesetapp.com&gt;<br>New in Mileset: your own workouts, with progress</div>' + mm.html;
  writeFileSync(process.env.PREVIEW + "/weekly-sam.html", page("Sam", m));
  writeFileSync(process.env.PREVIEW + "/weekly-jordan.html", page("Jordan", weeklyMail({body: body.replace("Sam", "Jordan"), card: cj, unsub: U})));
}
if (bad){ console.log(bad + " failed"); process.exit(1); }
console.log("all weekly mail checks passed");
