// Real Friends and club screens for milesetapp.com (Dec 22, 2026): the app from SRC against ITS OWN server code on this machine, with a
// throwaway database and made-up members. Never the live site or a real member. Needs `npm install` in SRC/api once.
//   SRC=<app checkout> CACHE=<folder> node tools/site_community.mjs    writes together-, club- and clubinvite-(dark|light).png
// Then `CACHE=<folder> node tools/site_graphics.mjs compose` makes the website files from them.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {spawn} from "node:child_process"; import {tmpdir} from "node:os";
import {chromium} from "playwright";
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), src = path.resolve(process.env.SRC || here), cache = path.resolve(process.env.CACHE || path.join(here, "tools", ".site-cache"));
fs.mkdirSync(cache, {recursive: true}); process.chdir(path.join(src, "api"));
const {d1exec} = await import(path.join(src, "tests/d1_local.mjs")), {freshDb} = await import(path.join(src, "tests/d1_template.mjs"));
const PORT = 8897, WEB = 8147, API = "http://127.0.0.1:" + PORT, SITE = "http://localhost:" + WEB, sleep = ms => new Promise(r => setTimeout(r, ms));
const NY = d => new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(d);
const day = n => NY(new Date(new Date(NY(new Date()) + "T12:00:00Z").getTime() + n * 864e5)), wd = n => (new Date(day(n) + "T12:00:00Z").getUTCDay() + 6) % 7;
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(src, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"Content-Type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(WEB);
const dir = fs.mkdtempSync(path.join(tmpdir(), "sitecomm-")); freshDb(dir);
const sql = q => JSON.parse(d1exec(dir, q))[0].results, mail = n => n + "@mileset-test.dev", str = v => v === null ? "NULL" : typeof v === "number" ? v : "'" + String(v).replace(/'/g, "''") + "'";
const ins = (tb, o) => "INSERT INTO " + tb + " (" + Object.keys(o).join() + ") VALUES (" + Object.values(o).map(str).join() + ")";
// the server below opens the 1.1 features by name, as on release day. The AI key isn't here, so the coach row is switched on in the reply only: no AI call is made
const {BUILD13} = await import(path.join(src, "api/build13.mjs")), OPEN = BUILD13.filter(k => k !== "connectask").join(",");
await import(path.join(src, "plan.js")); const HP = globalThis.HP, PLAN_V = HP.PLAN_V; let PROF;
const coached = (p, b) => { if (p !== "/api/me") return b; try { const m = JSON.parse(b); m.coach = true; m.ai = {on: true, asked: true, needs: false, available: true}; m.features = {...m.features, ask: true}; return JSON.stringify(m); } catch(e){ return b; } };
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none", "--var", "BUILD13_OPEN:" + OPEN], {cwd: path.join(src, "api"), stdio: "ignore", detached: true});
const b = await chromium.launch(); let failed = null;
try {
  for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const tok = {}, id = {}, call = async (who, m, p, d) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok[who] ? {Authorization: "Bearer " + tok[who]} : {})}, body: d ? JSON.stringify(d) : undefined}); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(m + " " + p + " " + who + " " + r.status + " " + JSON.stringify(j).slice(0, 200)); return j; };
  const C = (who, p, d) => call(who, d ? "POST" : "GET", "/api/community" + p, d);
  const NAMES = {casey: "Casey Runner", alex: "Alex Moreno", maya: "Maya Reed"};
  for (const n in NAMES){ tok[n] = (await call(null, "POST", "/api/signup", {email: mail(n), password: "Site-picture-123!", name: NAMES[n], agree: true, adult: true})).token;
    const s = -35 - wd(0); sql("UPDATE users SET created = '" + day(s) + "T10:00:00Z' WHERE email = '" + mail(n) + "'"); PROF = {name: NAMES[n].split(" ")[0], goal: "half", raceDate: day(84), weekly: 22, longest: 8, prDist: "10k", prSec: 3000, days: [0, 3, 4, 6], longDay: 6, lifts: 2, liftExp: "Some", weight: 160, heightIn: 69, age: 30, sex: "f", start: day(s), built: day(s), pv: PLAN_V}; await call(n, "PUT", "/api/profile", {profile: PROF});
    await call(n, "PUT", "/api/settings", {tz: "America/New_York", ai: false, tips: ["today", "plan", "food", "training", "activities", "moved"]}); await C(n, "/profile", {name: NAMES[n], handle: n + "_runs", focus: "run"}); }
  for (const u of sql("SELECT id, email FROM users")) id[u.email.split("@")[0]] = u.id;
  for (const n of ["alex", "maya"]){ await C(n, "/friend", {handle: "casey_runs", do: "add"}); await C("casey", "/friend", {handle: n + "_runs", do: "accept"}); }
  const run = (u, k, d, mi, min, name) => ins("activities", {id: "s" + k, user_id: u, source: "garmin", ext_id: "s" + k, date: day(d), type: "run", name, mi, minutes: min, avg_hr: 146, start_local: day(d) + "T06:42:00", created: new Date().toISOString()});
  sql([run(id.casey, "c", -wd(0), 6.5, 67.6, "Easy run"), run(id.maya, "m", 0, 6.2, 53.7, "Easy run"), run(id.maya, "ml", -2, 11, 98, "Long run"), run(id.alex, "a", 0, 4.5, 44, "Easy run")].join("; "));
  await C("maya", "/share", {activity: "sm"}); await C("maya", "/share", {activity: "sml"});
  // Casey has kept to the plan so far (as on the other pictures), so the plan isn't eased back for missed weeks
  { const q = []; for (const w of HP.buildPlan(PROF, day(0)).weeks) for (const d of w.days) if (d.date >= PROF.built && d.date < day(0)) d.sessions.forEach((x, i) => { q.push(ins("done", {user_id: id.casey, key: d.date + "-" + i}));
      if (d.date < day(-wd(0)) && x.mi) q.push(ins("activities", {id: "p" + d.date + i, user_id: id.casey, source: "garmin", ext_id: "p" + d.date + i, date: d.date, type: "run", name: x.type === "long" ? "Long run" : "Easy run", mi: x.mi, minutes: Math.round(x.mi * 10.4), avg_hr: 142, start_local: d.date + "T06:42:00", created: new Date().toISOString()})); }); sql(q.join("; ")); }
  // the club: Casey runs it, eleven more made-up runners in it, seven of them going on Sunday
  await C("casey", "/club", {}).catch(() => {});
  const phone = async theme => { const ctx = await b.newContext({viewport: {width: 390, height: 844}, deviceScaleFactor: 2, colorScheme: theme, timezoneId: "America/New_York", serviceWorkers: "block", hasTouch: true, isMobile: true}), p = await ctx.newPage(); await (await ctx.newCDPSession(p)).send("Emulation.setSafeAreaInsetsOverride", {insets: {top: 54, topMax: 54, bottom: 30, bottomMax: 30, left: 0, right: 0}}); p.on("pageerror", e => console.log("page error: " + e.message));
    await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo|accounts\.google|tile\.openstreetmap/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method(), H = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}; if (m === "OPTIONS") return r.fulfill({status: 204, headers: H});
      try { const h = {...r.request().headers(), origin: "http://localhost:8000"}; delete h.host; const x = await fetch(API + u.pathname + u.search, {method: m, headers: h, body: r.request().postData() || undefined}); await r.fulfill({status: x.status, headers: {...H, "content-type": x.headers.get("content-type") || "application/json"}, body: coached(u.pathname, Buffer.from(await x.arrayBuffer()))}); } catch(e){ await r.abort().catch(() => {}); } });
    await ctx.addInitScript(([tk, th]) => { try { localStorage.setItem("hp-token", tk); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-applast", "9"); localStorage.setItem("hy-actpop", JSON.stringify(["sc"])); localStorage.setItem("hy-theme", th); } catch(e){} }, [tok.casey, theme]);
    await p.goto(SITE + "/#activities"); await p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 20000}); await p.waitForTimeout(1500);
    const tap = async s => { await p.locator(s).first().click({timeout: 8000}); await p.waitForTimeout(700); }; return {p, ctx, tap}; };
  const S = ".back:not(.out) .sheet ", A = ".pane:not(.off) ";
  const friends = async o => { await o.p.evaluate(() => document.querySelector('#tabbar [data-tab="activities"]').click()); await o.p.waitForTimeout(600); await o.tap(A + '[data-act="cmseg"][data-k="friends"]'); };
  { const o = await phone("dark"); await friends(o); await o.tap(A + '[data-act="cmadd"]'); await o.tap(S + '[data-act="cmstart"]'); await o.p.fill(S + '[data-f="name"]', "Sunday Run Club"); await o.p.fill(S + '[data-f="about"]', "Easy miles, coffee after. All paces welcome."); await o.tap(S + '[data-act="cmstartgo"]');
    await o.p.waitForSelector(".cm-qr svg", {timeout: 9000}); await o.p.keyboard.press("Escape"); await o.p.waitForTimeout(900);
    await o.tap(A + '[data-act="cmmeet"]'); await o.tap(S + '[data-act="cmday"][data-k="6"]'); await o.p.fill(S + '[data-f="place"]', "Riverside Park gate"); await o.tap(S + '[data-act="cmmeetgo"]'); await o.ctx.close(); }
  const club = sql("SELECT id FROM crews")[0].id, iso = new Date().toISOString(), crew = [["Jo", 9.4], ["Dev", 8.1], ["Priya", 7.3], ["Sam", 5], ["Noor", 4.2], ["Theo", 3.1], ["Lena", 3], ["Marcus", 0], ["Ines", 0]];
  const cols = sql("SELECT * FROM users LIMIT 1")[0], q = [ins("crew_members", {crew_id: club, user_id: id.maya, nickname: "Maya", joined: iso}), ins("crew_members", {crew_id: club, user_id: id.alex, nickname: "Alex", joined: iso})];
  crew.forEach(([n, mi], i) => { const u = {...cols, id: "clubber" + i, email: "clubber" + i + "@mileset-test.dev", name: n}; for (const k in u) if (u[k] === null || /apple|google|token|ref/i.test(k)) delete u[k];
    q.push(ins("users", u), ins("crew_members", {crew_id: club, user_id: u.id, nickname: n, joined: iso})); if (mi) q.push(run(u.id, "k" + i, 0, mi, mi * 9.6, "Run")); });
  sql(q.join("; "));
  const going = sql("SELECT sql FROM sqlite_master WHERE name = 'community_going'")[0].sql; console.log(going);
  const sun = 6 - wd(0); globalThis.sun = sun;
  const gc = /\(([\s\S]*)\)/.exec(going)[1]; const dcol = /\b(date|day)\b/.exec(gc)[1], ccol = /\b(crew_id|club_id)\b/.exec(gc)[1], ex = /created/.test(gc);
  sql([id.maya, id.alex, "clubber0", "clubber1", "clubber2", "clubber4", "clubber6"].map(u => ins("community_going", {[ccol]: club, user_id: u, [dcol]: day(sun || 7), ...(ex ? {created: iso} : {})})).join("; "));
  await C("alex", "/train", {handle: "casey_runs", date: day(sun || 7), time: "07:00", place: "Riverside Park gate", kind: "long", mi: 9});
  await Promise.all(["dark", "light"].map(async theme => { const o = await phone(theme), shot = n => o.p.screenshot({path: path.join(cache, n + "-" + theme + ".png")}); await friends(o); await o.p.waitForTimeout(1200); await shot("together");
    await o.tap(A + '.cm-pills [data-act="crewopen"]'); await o.p.waitForTimeout(1400); await shot("club");
    await o.p.getByText("Invite", {exact: true}).first().click(); await o.p.waitForSelector(".cm-qr svg", {timeout: 9000}); await o.p.waitForTimeout(700); await shot("clubinvite"); await o.ctx.close(); }));
  console.log("saved together, club, clubinvite (dark and light) in " + cache);
} catch(e){ failed = e; console.log(e.stack); }
await b.close(); try { process.kill(-dev.pid); } catch(e){} srv.close(); srv.closeAllConnections(); fs.rmSync(dir, {recursive: true, force: true}); process.exit(failed ? 1 : 0);
