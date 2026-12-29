// The Friday member email (Dec 11, 2026). Pure checks on api/weekly_mail.mjs with made-up members (no live data): each
// member's week line comes only from their own plan and workouts, a member with no plan gets the email without it, the
// biggest feature leads in a big box with a picture of its screen, two smaller boxes follow, one red Open Mileset button, icons
// are pictures (Gmail shows no SVG), it keeps the unsubscribe link, and it goes from "The Mileset Team" at
// hello@milesetapp.com.
//   node tests/weekly_mail.mjs            (PREVIEW=dir also writes the two sample emails as .html files)
import "../plan.js";
import "../units.js";
import { weekCard, weeklyMail, weekLine, WEEKLY_FROM } from "../api/weekly_mail.mjs";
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

t(weekLine(cs) === "you got in all 24 miles and all 8 sessions this week. Next up is your long run on Sunday (6 mi).", "week line in words (" + weekLine(cs) + ")");
t(weekLine(cj) === "you got in 5 of 6 sessions this week. Next up is your strength today (lower body, light).", "week line for a sessions plan (" + weekLine(cj) + ")");
t(weekLine({last: "0 of 3 sessions", next: null}) === null && weekLine(null) === null, "nothing done and nothing next: no line");

import { editionFor } from "../api/weekly_features.mjs";
const body = "Hey Sam,\n\nThanks for training with Mileset.\n\nTraining tips on Instagram: https://www.instagram.com/milesetapp/\n\nThe Mileset Team";
const APP = "https://app.milesetapp.com/?m=1";
const feats = [
  {icon: "run", title: "Plans that build up to your peak", line: "Running plans now climb to a peak you choose.", link: APP + "#plan", kind: "plan", fresh: true},
  {icon: "fork", title: "Add food from Today", line: "Tap Add food at the top of Today.", link: APP, kind: "food", fresh: true},
  {icon: "swap", title: "Skip or move any workout", line: "Every workout card has Move and Skip.", link: APP + "#plan", kind: "session", fresh: false},
];
const U = "https://api.example/api/unsubscribe?u=1&s=x";
const m = weeklyMail({body, card: cs, features: feats, unsub: U, addr: "1 Test St"});
const at = s => m.html.indexOf(s);
t(at("Two new things, and one worth a try") > 0, "an honest headline (2 new, 1 older)");
t(m.html.lastIndexOf("Hey Sam, you got in all 24 miles") > at("Two new things") && at("Hey Sam,") < at("Plans that build up"), "name and the week line sit at the top, before the boxes");
t(at("Plans that build up") < at("Add food from Today") && at("Add food from Today") < at("Skip or move"), "the biggest feature leads, then the two smaller boxes");
t(/font-size:22px[^>]*>Plans that build up/.test(m.html) && /font-size:16px[^>]*>Add food from Today/.test(m.html), "the first box is the big one");
t(at("email/app-plan.jpg") > at("Plans that build up") && at("email/app-plan.jpg") < at("Add food from Today") && (m.html.match(/email\/app-/g) || []).length === 1, "the big box has a real picture of its screen, and only that box");
t((m.html.match(/>New</g) || []).length === 2 && (m.html.match(/>Worth a try</g) || []).length === 1, "new and older features are labelled as such");
t((m.html.match(/>Open Mileset</g) || []).length === 1 && /bgcolor="#A81F23"/.test(m.html), "one red Open Mileset button");
t((m.html.match(/>Open &rarr;</g) || []).length === 3 && m.html.includes('href="' + APP + '#plan"'), "a small Open link on each box, to its screen");
t(!/<svg|display:flex|<button/.test(m.html), "no drawn icons, flex or form buttons (Gmail drops them)");
t(/src="https:\/\/app\.milesetapp\.com\/brand\/email\/ic-run\.png"/.test(m.html) && /ic-fork\.png/.test(m.html) && /ic-swap\.png/.test(m.html), "each box's icon is a picture from the app's own icons");
t(m.html.includes(U.replace("&", "&amp;")) && m.text.includes("Unsubscribe: " + U), "keeps the unsubscribe link (html and text)");
t(at("Thanks for training") > at("Open Mileset") && />The Mileset Team<\/p>/.test(m.html), "the week's closing words and the team's sign-off come last");
t(m.text.startsWith("Hey Sam, you got in") && m.text.includes("New: Plans that build up to your peak") && m.text.includes("Worth a try: Skip or move any workout") && m.text.includes("Open Mileset: " + APP), "plain-text version carries the boxes too");
const n = weeklyMail({body, card: null, features: feats, unsub: U});
t(n.html.includes("Hey Sam, here's what's worth opening") && n.html.includes("Plans that build up"), "no plan: the email still goes, without the week line");
const z = weeklyMail({body: "Hey Sam,\n\nNew in Mileset this week:\n\nA thing.\n\nThe Mileset Team", card: cs, features: [], unsub: U});
t(!z.html.includes("for your training") && z.html.includes("A thing.") && z.html.includes(">Open Mileset<"), "no features (list couldn't be read): the words carry it, no boxes");
const x = weeklyMail({body: "Hey <b>Sam</b>,\n\nHi", card: {last: "<script>", next: null, tip: null}, features: [{icon: "../x", title: "<i>t</i>", line: "<img>", link: APP, kind: "x", fresh: true}], unsub: U});
t(!/<script>|<b>Sam|<i>t|<img>/.test(x.html) && /ic-spark\.png/.test(x.html), "member text and box text are escaped, unknown icons fall back");
t(WEEKLY_FROM === "Mileset <hello@milesetapp.com>", "sent from Mileset, like every other email, still hello@milesetapp.com");

// Dec 25, 2026: Matthew chose the features (the new look, Friends, run clubs)
const ed = editionFor("2026-12-25"), em = weeklyMail({body, card: cs, features: ed.cards, unsub: U}), ei = s => em.html.indexOf(s);
t(editionFor("2027-01-01") === null && editionFor("constructor") === null && ed.subject === "Mileset has a new look", "only Dec 25 has chosen features; every other Friday is picked as before");
t(ei("A new look, friends and run clubs") > 0 && ei(">Time for a new look") < ei(">Train with friends") && ei(">Train with friends") < ei(">Start a run club"), "Dec 25: new look, then Friends, then run clubs");
t(ei("email/app-today.jpg") > ei(">Time for a new look") && ei("email/app-friends.jpg") > ei(">Train with friends") && (em.html.match(/email\/app-/g) || []).length === 2, "Dec 25: the new Today on top and the Friends screen in its box");
t(ed.cards.every(c => /^https:\/\/app\.milesetapp\.com\/\?m=1#(today|activities)$/.test(c.link) && !/[\u2013\u2014]|\p{Extended_Pictographic}/u.test(c.title + c.line)) && /recovery/.test(ed.cards[0].line) && /food/.test(ed.cards[0].line), "Dec 25: links carry ?m=1, no dashes or emoji, food and recovery are named");
if (process.env.PREVIEW){
  mkdirSync(process.env.PREVIEW, {recursive: true});
  const page = (who, mm) => '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + who + '</title><body style="margin:0;background:#fff">' + mm.html;
  writeFileSync(process.env.PREVIEW + "/weekly-sam.html", page("Sam", m));
  writeFileSync(process.env.PREVIEW + "/weekly-jordan.html", page("Jordan", weeklyMail({body: body.replace("Sam", "Jordan"), card: cj, features: feats, unsub: U})));
}
if (bad){ console.log(bad + " failed"); process.exit(1); }
console.log("all weekly mail checks passed");
