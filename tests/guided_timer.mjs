// Guided timer for lift and class days (Dec 7, Matthew: "A guided timer for lift and class days ... calls out sets, rest and rounds
// like the running voice coach does"; "for the voice make sure the user can enable and disable it").
// A fake member with a mocked API (no live data), fake timers (page.clock), and stubs for speech, beeps and vibration. Checks:
//   - lifts: set N of M and reps, Done set starts the rest, +30 s, Skip rest, the next set called out when the rest ends
//   - rounds: "4 rounds, 40 s on and 20 s off: a · b" becomes work/rest with a 3-2-1 before each change; "N × (…)" too
//   - the voice switch: no speech when off, remembered on the phone, the same switch in Settings and on the run coach
//   - Save and check off: PUT /api/done for the session and POST /api/activity with the minutes
//   - layout at 320 and 390 wide, Dark and Light: nothing wider than the screen, every control at least 44 px
// Run: node tests/guided_timer.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const T = {".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8152;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": T[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || !extra ? "" : "\n     " + extra)); if (!ok) bad++; };
const day = n => { const d = new Date(Date.now() + n * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const TODAY = day(0), KEY = TODAY + "-0", MON = -((new Date().getDay() + 6) % 7);   // plans start on a Monday
const LIFT = {type: "lift", title: "Strength · lower body", steps: [["Back squat 4 × 5"], ["Romanian deadlift 3 × 8"], ["Plank 3 × 45 s"]]};
const CIRCUIT = {type: "cardio", title: "Circuit · 25 min", min: 25, steps: [["Warm up: 5 min brisk walk or easy cardio"], ["4 rounds, 40 s on and 20 s off: bodyweight squats · push-ups (on your knees is fine) · mountain climbers · reverse lunges · plank"], ["Cool down: 5 min easy walk"]]};
const DRILLS = {type: "cardio", title: "Speed drills · 20 min", min: 20, steps: [["6 × (20 s sprint, 40 s walk)"]]};
const HYROX = {type: "hyrox", title: "HYROX intervals · 4 rounds", min: 45, steps: [["4 rounds: 1 km run at race effort, then one station"], ["Rotate stations: SkiErg 500 m · sled push 2 × 25 m · sled pull 2 × 25 m · 15 burpee broad jumps"], ["No sled? Push a weighted prowler, or do 20 hard kettlebell swings instead"]]};
const profile = custom => ({name: "T", goal: "half", start: day(MON - 7), raceDate: day(70), goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 2, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, custom: {[KEY]: custom}});
const b = await chromium.launch();
async function open(sess, {theme = null, width = 390, keep = {}} = {}){
  const ctx = await b.newContext({viewport: {width, height: 844}}), p = await ctx.newPage(), errs = [], calls = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, r => { const u = new URL(r.request().url()), m = r.request().method(), body = r.request().postData();
    calls.push({m, path: u.pathname, body: body ? JSON.parse(body) : null});
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Tess", email: "t@t.test", terms_at: "2026-11-01T00:00:00Z", created: day(-20)}, profile: profile(sess), activities: [{id: "old", source: "manual", type: "run", name: "Easy run", date: day(-3), dist_mi: 3, dur_s: 1800}], done: [], health: [], weights: [], features: {ready2: true},
      ai: {on: false, asked: true, needs: false, available: false}, coach: false, garmin: {available: false, connected: false}, strava: {available: false, connected: false}}});
    if (u.pathname === "/api/activity" && m === "POST") return r.fulfill({json: {activity: {...JSON.parse(body), id: "new1", source: "manual"}}});
    return r.fulfill({json: {}}); });
  await ctx.addInitScript(([th, keep]) => {
    localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1");
    if (th) localStorage.setItem("hy-theme", th); for (const k in keep) localStorage.setItem(k, keep[k]);
    window.__said = []; window.__beeps = 0; window.__vib = [];
    Object.defineProperty(window, "speechSynthesis", {configurable: true, value: {speak: u => window.__said.push(u.text), cancel(){}, getVoices: () => []}});
    class FakeAudio { constructor(){ this.state = "running"; this.currentTime = 0; this.destination = {}; } resume(){ return Promise.resolve(); }
      createOscillator(){ return {type: "", frequency: {value: 0}, connect(){}, start(){ window.__beeps++; }, stop(){}}; }
      createGain(){ return {gain: {setValueAtTime(){}, exponentialRampToValueAtTime(){}}, connect(){}}; } }
    window.AudioContext = FakeAudio; window.webkitAudioContext = FakeAudio;
    Object.defineProperty(navigator, "vibrate", {configurable: true, value: x => { window.__vib.push(x); return true; }});
  }, [theme, keep]);
  await p.clock.install({time: new Date()});
  await p.goto("http://localhost:" + PORT + "/index.html"); await p.clock.runFor(2500); await p.waitForTimeout(300);
  return {p, ctx, errs, calls};
}
const GO = (p, x) => p.evaluate(x => { const b = document.createElement("button"); b.dataset.act = "go"; b.dataset.scr = x; document.querySelector(".view").appendChild(b); b.click(); }, x);
const txt = (p, q) => p.evaluate(q => { const e = document.querySelector(q); return e ? e.textContent.trim() : null; }, q);
const tap = async (p, gt) => { await p.click('#gtimer [data-gt="' + gt + '"]'); await p.waitForTimeout(30); };
const said = p => p.evaluate(() => window.__said.slice());
const run = async (p, ms) => { await p.clock.runFor(ms); await p.waitForTimeout(30); };
async function startGuided(p){ await GO(p, "session"); await p.clock.runFor(600); await p.waitForTimeout(200); const btn = await p.$('[data-act="gtstart"]'); if (!btn) return false; await btn.click(); await p.waitForTimeout(80); return !!(await p.$("#gtimer")); }

// ---------- lifts ----------
{ const {p, ctx, errs, calls} = await open(LIFT);
  await GO(p, "session"); await p.clock.runFor(600); await p.waitForTimeout(200);
  t(await p.$('[data-act="gtstart"]') != null && /Start guided/.test(await txt(p, '[data-act="gtstart"]')), "lift session: a Start guided button");
  t(await p.$('[data-act="play"]') == null, "lift session: no run coach button");
  await p.click('[data-act="gtstart"]'); await p.waitForTimeout(80);
  t(await p.$("#gtimer[role=dialog]") != null, "Start guided opens the full-screen timer");
  t(await txt(p, "#gtimer h2") === "Back squat" && /Set 1 of 4/.test(await txt(p, ".gt-now small")) && await txt(p, ".gt-reps") === "5 reps", "lift: exercise, Set 1 of 4 and the reps", [await txt(p, "#gtimer h2"), await txt(p, ".gt-now small"), await txt(p, ".gt-reps")].join(" | "));
  t(/Next exercise: Romanian deadlift/.test(await txt(p, ".gt-next")), "lift: next exercise preview", await txt(p, ".gt-next"));
  t((await said(p)).some(x => /Set 1 of 4\. Back squat, 5 reps\./.test(x)), "lift: the voice calls the first set", (await said(p)).join(" / "));
  await tap(p, "done");
  t(/Rest/.test(await txt(p, ".gt-now small")) && await txt(p, ".pl-big") === "2:30", "Done set starts a 2:30 rest for a heavy main lift", await txt(p, ".pl-big"));
  await run(p, 60000); t(await txt(p, ".pl-big") === "1:30", "the rest counts down", await txt(p, ".pl-big"));
  await tap(p, "more"); t(await txt(p, ".pl-big") === "2:00", "+30 s adds half a minute", await txt(p, ".pl-big"));
  const b0 = await p.evaluate(() => window.__beeps);
  await run(p, 119000); await run(p, 1500);
  t(/Set 2 of 4/.test(await txt(p, ".gt-now small")), "when the rest ends, set 2 is up", await txt(p, ".gt-now small"));
  t((await said(p)).some(x => x === "Set 2. Back squat, 5 reps."), "the voice says \"Set 2. Back squat, 5 reps.\"", (await said(p)).slice(-3).join(" / "));
  t((await said(p)).includes("10 seconds"), "a 10-second warning before the set");
  t(await p.evaluate(() => window.__beeps) - b0 >= 4, "3-2-1 beeps and a long beep at the end of the rest");
  t(await p.evaluate(() => window.__vib.length) >= 1, "the phone vibrates when the rest ends");
  await tap(p, "done"); await tap(p, "skip");
  t(/Set 3 of 4/.test(await txt(p, ".gt-now small")), "Skip rest goes straight to the next set", await txt(p, ".gt-now small"));
  await tap(p, "done"); await tap(p, "skip"); await tap(p, "done");
  t(/Next: Romanian deadlift/.test(await txt(p, "#gtimer h2")) && await txt(p, ".pl-big") === "2:30", "after the last set, the rest shows the next exercise", await txt(p, "#gtimer h2") + " " + await txt(p, ".pl-big"));
  await tap(p, "skip");
  t(await txt(p, "#gtimer h2") === "Romanian deadlift" && /Set 1 of 3 · exercise 2 of 3/.test(await txt(p, ".gt-now small")), "then exercise 2, set 1 of 3", await txt(p, ".gt-now small"));
  await tap(p, "done"); t(await txt(p, ".pl-big") === "2:00", "a lighter main lift rests 2:00", await txt(p, ".pl-big"));
  // pause holds the clock
  await tap(p, "pause"); await run(p, 30000); t(await txt(p, ".pl-big") === "2:00", "Pause stops the rest clock", await txt(p, ".pl-big"));
  await tap(p, "pause"); await run(p, 10250); t(await txt(p, ".pl-big") === "1:50", "Resume carries on", await txt(p, ".pl-big"));
  // voice off: no more speech
  await tap(p, "voice");
  t(await p.getAttribute('#gtimer [data-gt="voice"]', "aria-pressed") === "false" && await p.evaluate(() => localStorage.getItem("hy-voice")) === "off", "the speaker switch turns the voice off and remembers it");
  const n0 = (await said(p)).length; await tap(p, "skip"); await tap(p, "done"); await run(p, 125000);
  t((await said(p)).length === n0, "voice off: nothing is spoken", (await said(p)).slice(n0).join(" / "));
  t(await p.evaluate(() => window.__beeps) > b0 + 4, "voice off: beeps still mark the changes");
  await tap(p, "beep"); t(await p.evaluate(() => localStorage.getItem("hy-beep")) === "off" && await p.getAttribute('#gtimer [data-gt="beep"]', "aria-pressed") === "false", "beeps can be silenced too");
  { const b1 = await p.evaluate(() => window.__beeps); await tap(p, "done"); await run(p, 125000); t(await p.evaluate(() => window.__beeps) === b1, "beeps off: no beeps"); }
  t(/Voice and beeps are off/.test(await txt(p, ".gt-note") || ""), "with both off the screen says so", await txt(p, ".gt-note"));
  // a timed hold
  await p.evaluate(() => { for (let i = 0; i < 3; i++){ const d = document.querySelector('#gtimer [data-gt="done"]'); if (d) d.click(); const s = document.querySelector('#gtimer [data-gt="skip"]'); if (s) s.click(); } });
  t(await txt(p, "#gtimer h2") === "Plank" && /Start 45 s/.test(await txt(p, '[data-gt="hold"]') || ""), "a hold gets a Start 45 s button", await txt(p, "#gtimer h2"));
  await tap(p, "hold"); await run(p, 20000); t(await txt(p, ".pl-big") === "0:25", "the hold counts down", await txt(p, ".pl-big"));
  await run(p, 26000); t(/Rest/.test(await txt(p, ".gt-now small")), "the hold ends by itself and the rest starts");
  // end and log
  await tap(p, "end");
  t(/Ended early/.test(await txt(p, ".gt-now small")) && /of 10 sets/.test(await txt(p, ".gt-sum")), "End workout shows the summary", await txt(p, ".gt-sum"));
  t(await p.$("#gt-w:checked") != null, "lifts: Add my weights after is ticked");
  await tap(p, "save"); await p.waitForTimeout(400); await p.clock.runFor(800); await p.waitForTimeout(300);
  const done = calls.find(c => c.path === "/api/done" && c.m === "PUT"), act = calls.find(c => c.path === "/api/activity" && c.m === "POST");
  t(done && done.body.key === KEY && done.body.done === true, "Save and check off checks the session off (same call as I did it)", JSON.stringify(done && done.body));
  t(act && act.body.type === "lift" && act.body.minutes >= 5 && act.body.name === LIFT.title, "and logs a strength workout with its minutes", JSON.stringify(act && act.body));
  t(await p.$("#gtimer") == null && await p.$(".liftlog") != null, "then the weights form opens on the session");
  t(!errs.length, "lift: no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close(); }

// ---------- the voice setting is remembered and shared ----------
{ const {p, ctx, errs} = await open(LIFT, {keep: {"hy-voice": "off"}});
  await startGuided(p);
  t(await p.getAttribute('#gtimer [data-gt="voice"]', "aria-pressed") === "false" && !(await said(p)).length, "voice off stays off after a reload, and nothing is said");
  await tap(p, "voice"); t((await said(p)).includes("Voice on") && await p.evaluate(() => localStorage.getItem("hy-voice")) === "on", "switching it back on speaks again");
  await tap(p, "end"); await tap(p, "nosave"); await p.waitForTimeout(200);
  t(await p.$("#gtimer") == null, "Don't save closes the timer");
  await GO(p, "set-train"); await p.clock.runFor(600); await p.waitForTimeout(200);
  t(await p.$('input[data-vc="voice"]:checked') != null && await p.$('input[data-vc="beep"]') != null, "Settings, Coaching and training: Voice coach and Beep switches");
  await p.click('input[data-vc="voice"] + span'); await p.waitForTimeout(100);
  t(await p.evaluate(() => localStorage.getItem("hy-voice")) === "off", "the Settings switch is the same setting");
  t(!errs.length, "settings: no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close(); }

// ---------- rounds ----------
{ const {p, ctx, errs, calls} = await open(CIRCUIT);
  t(await startGuided(p), "circuit session: Start guided opens the timer");
  t(/Get ready/.test(await txt(p, ".gt-now small")) && await txt(p, ".pl-big") === "0:10", "rounds start with a 10-second get ready", await txt(p, ".pl-big"));
  const b0 = await p.evaluate(() => window.__beeps);
  await run(p, 7100); t(await txt(p, ".pl-big") === "3", "the last three seconds count 3-2-1 big", await txt(p, ".pl-big"));
  await run(p, 3000);
  t(/Warm up/.test(await txt(p, ".gt-now small")) && await txt(p, ".pl-big") === "5:00", "then the 5 min warm-up", await txt(p, ".gt-now small") + " " + await txt(p, ".pl-big"));
  t(await p.evaluate(() => window.__beeps) - b0 >= 4, "3-2-1 beeps and a change beep");
  await run(p, 300000);
  t(/Round 1 of 4/.test(await txt(p, ".gt-now small")) && await txt(p, "#gtimer h2") === "Bodyweight squats" && await txt(p, ".pl-big") === "0:40", "round 1: 40 s of squats", await txt(p, ".gt-now small") + " " + await txt(p, "#gtimer h2") + " " + await txt(p, ".pl-big"));
  t(/Next: rest 0:20, then Push-ups/.test(await txt(p, ".gt-next")), "what's next is shown", await txt(p, ".gt-next"));
  t((await said(p)).some(x => /^Round 1 of 4\. Bodyweight squats\. 40 seconds\./.test(x)), "the voice calls the round", (await said(p)).slice(-2).join(" / "));
  await run(p, 40000);
  t(/^Rest/.test(await txt(p, ".gt-now small")) && await txt(p, ".pl-big") === "0:20", "then 20 s off", await txt(p, ".gt-now small") + " " + await txt(p, ".pl-big"));
  await run(p, 20000);
  t(await txt(p, "#gtimer h2") === "Push-ups (on your knees is fine)" && await txt(p, ".pl-big") === "0:40", "then push-ups, 40 s on", await txt(p, "#gtimer h2"));
  await tap(p, "pause"); await run(p, 15000); t(await txt(p, ".pl-big") === "0:40", "Pause holds the round", await txt(p, ".pl-big"));
  await tap(p, "pause"); await tap(p, "skip"); t(/^Rest/.test(await txt(p, ".gt-now small")), "Skip moves on");
  // run to round 4's last station: 4 × 5 work + 19 rests of 20 s
  await run(p, 20000 + 3 * 40000 + 3 * 20000 + 3 * 300000);   // more than enough; the cool-down is 5 min
  t(/Round 4 of 4|Cool down/.test(await txt(p, ".gt-now small")), "the rounds run through to round 4 and the cool-down", await txt(p, ".gt-now small"));
  await tap(p, "end"); await tap(p, "save"); await p.waitForTimeout(400); await p.clock.runFor(800); await p.waitForTimeout(200);
  const done = calls.find(c => c.path === "/api/done" && c.m === "PUT"), act = calls.find(c => c.path === "/api/activity" && c.m === "POST");
  t(done && done.body.key === KEY && act && act.body.type === "other" && act.body.minutes >= 20, "rounds: Save and check off logs it", JSON.stringify(act && act.body));
  t(!errs.length, "rounds: no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close(); }

// ---------- N × (…) and HYROX stations ----------
{ const {p, ctx, errs} = await open(DRILLS);
  t(await startGuided(p), "\"6 × (20 s sprint, 40 s walk)\": Start guided");
  await run(p, 10100);
  t(await txt(p, "#gtimer h2") === "20 s sprint" && await txt(p, ".pl-big") === "0:20" && /Round 1 of 6/.test(await txt(p, ".gt-now small")), "sprint 20 s, round 1 of 6", await txt(p, "#gtimer h2") + " " + await txt(p, ".pl-big"));
  await run(p, 20000); t(await txt(p, "#gtimer h2") === "40 s walk" && /^Rest/.test(await txt(p, ".gt-now small")) && await txt(p, ".pl-big") === "0:40", "then a 40 s walk as rest", await txt(p, "#gtimer h2"));
  t(!errs.length, "drills: no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close(); }
{ const {p, ctx, errs} = await open(HYROX);
  t(await startGuided(p), "HYROX intervals: Start guided");
  await run(p, 10100);
  t(await txt(p, "#gtimer h2") === "1 km run at race effort" && /Round 1 of 4/.test(await txt(p, ".gt-now small")) && await p.$('#gtimer .gt-main[data-gt="done"]') != null, "an untimed 1 km run waits for Done", await txt(p, "#gtimer h2"));
  await run(p, 65000); t(await txt(p, ".pl-big") === "1:05", "and counts up while you do it", await txt(p, ".pl-big"));
  await tap(p, "done"); t(await txt(p, "#gtimer h2") === "SkiErg 500 m", "round 1's station is the first in the rotation", await txt(p, "#gtimer h2"));
  await tap(p, "done"); await tap(p, "done"); t(await txt(p, "#gtimer h2") === "Sled push 2 × 25 m" && /Round 2 of 4/.test(await txt(p, ".gt-now small")), "round 2 rotates to the next station", await txt(p, "#gtimer h2"));
  t(!errs.length, "HYROX: no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close(); }

// ---------- layout: 320 and 390, Dark and Light ----------
for (const theme of [null, "light"]) for (const width of [320, 390]){
  const {p, ctx, errs} = await open(LIFT, {theme, width}), name = (theme || "dark") + " " + width;
  await startGuided(p);
  const check = async (label) => {
    const r = await p.evaluate(() => { const el = document.getElementById("gtimer"), out = [];
      if (el.scrollWidth > el.clientWidth + 1) out.push("wider than the screen (" + el.scrollWidth + ")");
      el.querySelectorAll("button").forEach(b => { const r = b.getBoundingClientRect(); if (r.width < 44 || r.height < 44) out.push((b.dataset.gt || b.textContent) + " " + Math.round(r.width) + "×" + Math.round(r.height)); if (r.right > innerWidth + 1 || r.left < -1) out.push((b.dataset.gt || "") + " off screen"); });
      const h = el.querySelector("h2"); if (h && h.getBoundingClientRect().right > innerWidth) out.push("title runs off");
      return out; });
    t(!r.length, name + ", " + label + ": fits, every control 44 px or more", r.join(" | "));
  };
  await check("mid-set"); await tap(p, "done"); await check("rest");
  if (theme === "light"){
    const c = await p.evaluate(() => { const e = document.getElementById("gtimer"), bg = getComputedStyle(document.body).backgroundColor, ink = getComputedStyle(e.querySelector("h2")).color, m = getComputedStyle(e.querySelector("[data-gt=skip]")); return [bg, ink, m.color]; });
    const lum = s => { const [r, g, bl] = s.match(/\d+/g).map(Number); return (r + g + bl) / 3; };
    t(lum(c[0]) > 200 && lum(c[1]) < 80 && lum(c[2]) < 80, name + ": light page, dark text", c.join(" | "));
    await tap(p, "skip"); const w = await p.evaluate(() => getComputedStyle(document.querySelector("#gtimer .gt-main")).color);
    t(w === "rgb(255, 255, 255)", name + ": the Done set button keeps a white label", w);
  }
  t(!errs.length, name + ": no page errors" + (errs.length ? ": " + errs.join(" | ") : ""));
  await ctx.close();
}
await b.close(); srv.close(); process.exit(bad ? 1 : 0);
