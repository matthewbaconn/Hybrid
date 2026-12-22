// Rebuilding a plan (Dec 3, 2026): #254 moved `delete prof.swaps; ...myWorkouts...` into the end of a // comment, so a
// rebuilt plan kept the old plan's moved days (swaps are by date, so they swapped the NEW plan's workouts) and a
// member's own workouts only survived if setup happened to carry them. tests/day_one.mjs caught it by text only.
// This walks the real flow with a mocked API. Checks:
//   - Dec 22, 2026 (Matthew: fix rebuilding dropping workouts a member moved): a run moved to an open day stays there after Edit goals,
//     as HP.keepMoves decides (it only keeps a move that means the same in the new plan and adds no clash: tests/improved_plan.mjs);
//     a move that's over is not carried; still has myWorkouts, and a new built date
//   - the code line runs (not inside a comment)
// Run: node tests/rebuild_keeps.mjs  (serves this folder itself)
import {chromium} from "playwright";
import {createRequire} from "node:module"; createRequire(import.meta.url)("../plan.js"); const HP = globalThis.HP;
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8112;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const app = fs.readFileSync(path.join(root, "index.html"), "utf8");
t(app.split("\n").some(l => /^\s*if \(plan && plan\.profile\.myWorkouts && !prof\.myWorkouts\)/.test(l)), "the rebuild lines that keep moved days and your own workouts are code, not a comment");
t(app.split("\n").some(l => /^\s*delete prof\.adds; .*HP\.withMoves\(prof, kept\);/.test(l)), "moved workouts go through HP.keepMoves");
const iso = x => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
const today = iso(new Date()), add = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return iso(x); };
const dw = d => (new Date(d + "T12:00:00").getDay() + 6) % 7, monday = add(today, -dw(today));
const old = add(monday, -14);
const mine = {id: "w1", name: "Leg day A", items: [{ex: "Back squat", sets: 3, reps: 5}]};
const profile = {name: "Casey", goal: "10k", raceDate: add(today, 70), weekly: 15, longest: 6, prDist: "none", days: [1, 3, 5], longDay: 5, lifts: 0,
  liftExp: "Some", weight: 170, start: old, built: old, pv: 2, myWorkouts: [mine]};
// the next run at least a day off, moved to the open day before or after it (whichever the move sheet allows with no warning)
const oldPlan = HP.buildPlan(profile, today); let move = null;
for (let k = 1; k < 9 && !move; k++) for (const j of [1, -1]){ const a = add(today, k), b = add(a, j), x = HP.dayOf(oldPlan, a), y = HP.dayOf(oldPlan, b);
  if (b > today && x && y && x.sessions.length && x.sessions[0].type === "easy" && !y.sessions.length && !HP.swapCheck(oldPlan, a, b).length){ move = [a, b]; break; } }
if (!move) throw new Error("no run to move");
profile.swaps = [[add(old, 1), add(old, 2)], move];
const b = await chromium.launch();
try {
  const ctx = await b.newContext({viewport: {width: 390, height: 844}});
  await ctx.addInitScript(() => { try { localStorage.setItem("hp-token", "test"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-new", "9999"); } catch(e){} });
  const p = await ctx.newPage(), state = {saved: null};
  p.on("pageerror", e => { console.log("FAIL page error: " + e.message); bad++; });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => {
    const u = new URL(r.request().url());
    if (u.pathname === "/api/me") return r.fulfill({json: {user: {id: "u1", name: "Casey Runner", email: "u1@t.test", terms_at: "2026-11-01T10:00:00Z"}, profile, activities: [], done: [], features: {}, strava: {available: false, connected: false}}});
    if (u.pathname === "/api/profile" && r.request().method() === "PUT"){ state.saved = JSON.parse(r.request().postData() || "{}").profile; return r.fulfill({json: {ok: true}}); }
    return r.fulfill({json: {}});
  });
  await p.goto("http://localhost:" + PORT + "/");
  await p.waitForSelector("#tabbar", {timeout: 15000}); await p.waitForTimeout(800);
  // open setup the same way More > Edit plan does
  await p.evaluate(() => { const el = document.createElement("button"); el.dataset.act = "edit"; el.style.display = "none"; document.body.appendChild(el); el.click(); });
  await p.waitForSelector('[data-act="next"]', {timeout: 5000});
  for (let i = 0; i < 14 && !state.saved; i++){
    const no = p.locator('[data-act="wtpick"]').last();   // the weigh-in question sits between two steps since Build 11
    if (await no.count()){ await no.click(); await p.waitForTimeout(200); }
    const nx = await p.$('[data-act="next"],[data-act="wtnext"]'); if (!nx) break;
    await nx.click(); await p.waitForTimeout(500); if (process.env.DBG) console.log("step", i, (await p.evaluate(() => (document.querySelector("h2.sec-t")||{}).textContent + " | err: " + ((document.querySelector("#s-err")||{}).textContent||""))));
  }
  await p.waitForTimeout(1000);
  const s = state.saved;
  t(!!s, "stepping through Edit plan builds and saves a new plan");
  t(!!s && JSON.stringify(s.swaps) === JSON.stringify([move]), "the run they moved is still moved, and the old, finished move is gone (" + JSON.stringify(s && s.swaps) + ")");
  { const x = s && HP.dayOf(HP.buildPlan(s, today), move[1]); t(!!x && x.sessions.some(q => q.mi > 0), "so the new plan has a run on the day they picked"); }
  t(!!s && Array.isArray(s.myWorkouts) && s.myWorkouts.length === 1 && s.myWorkouts[0].name === "Leg day A", "the member's own workout survives the rebuild");
  t(!!s && s.built === today, "the new plan's built date is today (" + (s && s.built) + ")");
  await ctx.close();
} catch(e){ console.log("FAIL " + e.message); bad++; }
await b.close(); srv.close();
console.log(bad ? bad + " failed" : "ALL PASS");
process.exit(bad ? 1 : 0);
