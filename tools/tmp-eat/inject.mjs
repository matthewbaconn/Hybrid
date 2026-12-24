// temporary: the built iPhone app with a made-up member and a faked server, to picture the food numbers. node inject.mjs <file> <who> <theme>
import fs from "node:fs";
const [, , f, who, theme] = process.argv; let h = fs.readFileSync(f + ".orig", "utf8");
const RUN = {name: "Tess", goal: "half", raceDate: "2027-04-25", goalSec: null, weekly: 15, longest: 5, days: [0, 2, 4, 6], longDay: 6, lifts: 2, liftDays: [1, 3], liftExp: "Some", prDist: "none", weight: 165, goalWeight: null, age: 35, sex: "m", bodyGoal: "maintain", start: "2027-01-04", built: "2027-01-04", pv: 4};
const P = {runner: RUN, free: {...RUN, sex: "f", heightIn: 67, daily: "sit"}, century: {...RUN, goal: "bike", bikeEvent: "100", raceDate: "2027-05-01", longRide: 40, hours: 7, weekly: 0, longest: 0}}[who];
const FREE = who !== "free" ? {} : {entitlement: {tier: "free", active: false, paid: false, source: null, expires_at: null, trial: false, founding_no: null, paywall: true}, limits: {limited: true, paywall_enabled: true, auto_adjust: false, dynamic_fuel: false, watch_workouts: false, meal_prep: false, race_search: false, max_devices: 1, primary_device: null, paused_devices: []}};
const me = {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: "2027-01-04T15:00:00Z"}, profile: P, done: ["2027-01-04-0", "2027-01-05-0"], activities: [], lifts: [], food: [], weights: [], checkins: [], health: [], settings: {tz: "America/New_York", onb: {done: true}}, gear: [], features: {simple: true, eatplan: true}, strava: {}, garmin: {}, ...FREE};
const js = `<script>(function(){
const R = Date, at = R.parse("2027-01-06T14:00:00Z"), off = at - R.now();
window.Date = class extends R { constructor(...a){ if (a.length) super(...a); else super(R.now() + off); } static now(){ return R.now() + off; } };
const L = localStorage; L.clear(); L.setItem("hp-token","test"); L.setItem("hy-nonew","1"); L.setItem("hy-new","9999"); L.setItem("hy-nask", String(Date.now())); L.setItem("hy-ftour","1"); L.setItem("hy-actpop","[]"); L.setItem("hy-theme","${theme}"); L.setItem("hp-intro-seen","1");
const me = ${JSON.stringify(me)};
window.fetch = async u => new Response(JSON.stringify(/\\/api\\/me$/.test(String(u)) ? me : {}), {status:200, headers:{"Content-Type":"application/json"}});
window.addEventListener("error", e => console.log("EATERR " + e.message));
const say = s => console.log("EATSTEP " + s + " " + [...document.querySelectorAll(".ob-eat, .ob-week, .pv6-food, .pv6-day .eat")].filter(e => e.getClientRects().length).map(e => e.innerText.replace(/\\s+/g, " ")).join(" | ")), E = x => window.__t.ev(x);
const wait = () => { if (!window.__t || !E("!!plan")) return setTimeout(wait, 500);
  setTimeout(() => { E('closeMenu(); obPost = {g: {picks: [], phase: null, open: null, err: ""}, d1: {}, steps: ["ready"], i: 0, picks: []}; render(); 1'); window.scrollTo(0, 0); setTimeout(() => say("ready"), 1500); }, 5000);
  setTimeout(() => { const b = document.querySelector('.obg-ready [data-act="gnext"]'); console.log("EATTAP " + (b ? b.innerText : "none")); if (b) b.click(); }, 50000);
  setTimeout(() => { E('closeMenu(); setTab("plan"); 1'); }, 56000); setTimeout(() => { window.scrollTo(0, 0); setTimeout(() => say("plan"), 1000); }, 60000);
  setTimeout(() => { const e = document.querySelector(".pv6-days"); window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 130); setTimeout(() => say("days"), 1000); }, 95000);
}; wait();
})();</script>`;
const i = h.search(/\}\)\(\);\r?\n<\/script>\s*<script>setTimeout/); if (i < 0) throw new Error("no hook place");
h = h.slice(0, i) + "window.__t = {ev: s => eval(s)};\n" + h.slice(i);
h = h.replace('<script src="units.js">', () => js + '<script src="units.js">'); if (!h.includes("EATSTEP")) throw new Error("not injected"); fs.writeFileSync(f, h);
