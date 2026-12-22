// Community in the app (Dec 21, 2026, Build 11): friends, profiles, sharing, train together, same race, clubs, medals, invite links.
// Matthew: "make sure it all looks ios native and follows the rest of the app", "i do not want it to be overwhelming".
// The real app against the REAL server code (its own local Worker and a throwaway database), two phones side by side, with a stand-in
// AI for the photo check. Made-up members only: Ann, Ben and Cat. Nothing reaches the live site.
//   cd api && node ../tests/community_ui.mjs        SHOTS=<dir> also saves every screen, dark and light
import {strayBoxes} from "./box_fit.mjs";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import {spawn} from "node:child_process"; import {tmpdir} from "node:os";
import {chromium} from "playwright";
import {d1exec} from "./d1_local.mjs"; import {freshDb} from "./d1_template.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."), SHOTS = process.env.SHOTS || "", FACES = process.env.FACES || "";
const PORT = 8896, MOCK = 9996, WEB = 8146, API = "http://127.0.0.1:" + PORT, SITE = "http://localhost:" + WEB, PASS = "Community-test-123!";
let bad = 0; const t = (ok, name, extra) => { console.log((ok ? "ok   " : "FAIL ") + name + (ok || extra == null ? "" : "\n     " + String(extra).slice(0, 600))); if (!ok) bad++; };
const sleep = ms => new Promise(r => setTimeout(r, ms)), P2 = n => String(n).padStart(2, "0");
// the phones run on New York time, so the seeded days do too (a run dated by the server's clock was "today" in the evening)
const NY = d => new Intl.DateTimeFormat("en-CA", {timeZone: "America/New_York"}).format(d);
const day = n => NY(new Date(new Date(NY(new Date()) + "T12:00:00Z").getTime() + n * 864e5));
const monday = n => day(n - (new Date(day(n) + "T12:00:00Z").getUTCDay() + 6) % 7);   // plans always start on a Monday
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; }
    if (p === "/index.html") b = Buffer.from(b.toString().replace("function cmQrSvg(", "window.__t = {cmQr, drawSticker, acts: () => acts, medals: () => cmMedals()};\nfunction cmQrSvg("));   // the test reads the QR squares and the share card
    r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(WEB);
const mock = http.createServer((q, r) => { q.resume(); q.on("end", () => { r.setHeader("Content-Type", "application/json"); r.end(JSON.stringify({stop_reason: "end_turn", usage: {input_tokens: 90, output_tokens: 2}, content: [{type: "text", text: "OK"}]})); }); }).listen(MOCK, "127.0.0.1");
const dir = fs.mkdtempSync(path.join(tmpdir(), "commui-")); freshDb(dir);
const sql = q => JSON.parse(d1exec(dir, q))[0].results, mail = n => n + "-ui@mileset-test.dev";
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir,
  ...Object.entries({ANTHROPIC_URL: "http://127.0.0.1:" + MOCK + "/v1/messages", ANTHROPIC_API_KEY: "test-key", OWNER_EMAIL: mail("own"), OUTBOX_URL: "http://127.0.0.1:1/none"}).flatMap(([k, v]) => ["--var", k + ":" + v])], {cwd: path.join(root, "api"), stdio: "ignore", detached: true});
const b = await chromium.launch();
const stop = async () => { try { await b.close(); } catch(e){} try { process.kill(-dev.pid); } catch(e){} mock.close(); srv.close(); mock.closeAllConnections(); srv.closeAllConnections(); fs.rmSync(dir, {recursive: true, force: true}); };
const enc = pts => { let out = "", a = 0, g = 0; const one = v => { v = v < 0 ? ~(v << 1) : v << 1; let s = ""; while (v >= 32){ s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const [x, y] of pts){ const p = Math.round(x * 1e5), q = Math.round(y * 1e5); out += one(p - a) + one(q - g); a = p; g = q; } return out; };
const loop = Array.from({length: 121}, (_, i) => { const a = i / 120 * 2 * Math.PI, w = 1 + .2 * Math.sin(3 * a) + .1 * Math.cos(5 * a); return [38.89 + .018 * w * Math.sin(a), -77.03 + .02 * w * Math.cos(a)]; });

try {
  for (let i = 0; i < 90; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const tok = {}, id = {}, call = async (who, m, p, d) => { const r = await fetch(API + p, {method: m, headers: {"Content-Type": "application/json", Origin: "http://localhost:8000", ...(tok[who] ? {Authorization: "Bearer " + tok[who]} : {})}, body: d ? JSON.stringify(d) : undefined}); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
  const C = (who, p, d) => call(who, d ? "POST" : "GET", "/api/community" + p, d);
  const NAMES = {ann: "Ann Rivera", ben: "Ben Okafor", cat: "Cat Lindqvist", own: "Owner Test"};
  for (const n in NAMES) tok[n] = (await call(null, "POST", "/api/signup", {email: mail(n), password: PASS, name: NAMES[n], agree: true, adult: true})).token;
  for (const u of sql("SELECT id, email FROM users")) id[u.email.split("-")[0]] = u.id;
  const prof = (n, x) => ({name: n, goal: "half", raceName: "Richmond Half", raceDate: day(61), goalSec: 6300, weekly: 24, longest: 9, prDist: "10k", prSec: 2880, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 2, liftDays: [1, 4], liftExp: "Some", ownWeek: 1, weight: 168, heightIn: 69, age: 31, sex: "f", start: monday(-24), built: day(-24), pv: 3, peak: 40, ...x});
  for (const n in NAMES){ const r = await call(n, "PUT", "/api/profile", {profile: prof(n)}); if (r.s !== 200) t(false, "plan saved for " + n, JSON.stringify(r)); await call(n, "PUT", "/api/settings", {tz: "America/New_York", ai: true}); }
  const act = (n, k, x) => { const o = {id: "ui" + n + k, user_id: id[n], source: "garmin", ext_id: "u" + k, date: day(-2), type: "run", name: "Morning run", mi: 6.2, minutes: 53.7, avg_hr: 147, start_local: day(-2) + "T06:42:00", created: new Date(Date.now() - 4 * 864e5).toISOString(), ...x};
    return "INSERT INTO activities (" + Object.keys(o).join() + ") VALUES (" + Object.values(o).map(v => v === null ? "NULL" : typeof v === "number" ? v : "'" + String(v).replace(/'/g, "''") + "'").join() + ")"; };
  const lift = (n, ex, w, d) => "INSERT INTO lift_logs (user_id, date, ex, weight, reps, sets, hit, updated) VALUES ('" + id[n] + "', '" + day(d) + "', '" + ex + "', " + w + ", 5, 3, 1, 'x')";
  sql([act("ann", "r1", {poly: enc(loop)}), act("ann", "l1", {type: "lift", mi: 0, source: "manual", date: day(-3), start_local: day(-3) + "T17:30:00", name: "Lower body"}), act("ann", "st", {source: "strava", date: day(-4), start_local: day(-4) + "T07:00:00", name: "Strava ride", type: "bike", mi: 18}),
    act("ann", "r2", {date: day(-9), start_local: day(-9) + "T07:00:00", mi: 13.2, minutes: 121, name: "Long run"}), act("ben", "r1", {name: "Easy run", title: "Easy river run", mi: 5, minutes: 47, poly: enc(loop.map(p => [p[0] + .1, p[1]]))}), act("ben", "l1", {type: "lift", mi: 0, minutes: 48, source: "manual", date: day(-3), start_local: day(-3) + "T18:00:00", name: "Upper body"}),
    lift("ann", "Back squat", 225, -3), lift("ann", "Bench press", 95, -3), lift("ben", "Bench press", 185, -3), lift("ben", "Pull-up", 0, -3)].join("; "));

  const phones = globalThis.__phones = {};
  async function phone(n, opt = {}){
    const ctx = await b.newContext({viewport: {width: opt.w || 393, height: 852}, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: opt.theme || "dark", timezoneId: "America/New_York", serviceWorkers: "block", hasTouch: true}), p = await ctx.newPage(), errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.route(/fonts\.googleapis|fonts\.gstatic|open-meteo|accounts\.google/, r => r.abort()); await p.route(/tile\.openstreetmap/, r => r.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()), m = r.request().method(), H = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"};
      if (m === "OPTIONS") return r.fulfill({status: 204, headers: H});
      if (opt.old && /\/api\/(community|join)/.test(u.pathname)) return r.fulfill({status: 404, headers: H, json: {error: "Not found"}});
      try { const h = {...r.request().headers(), origin: "http://localhost:8000"}; delete h.host; const x = await fetch(API + u.pathname + u.search, {method: m, headers: h, body: r.request().postData() || undefined}); await r.fulfill({status: x.status, headers: {...H, "content-type": x.headers.get("content-type") || "application/json"}, body: Buffer.from(await x.arrayBuffer())}); } catch(e){ await r.abort().catch(() => {}); } });
    await ctx.addInitScript(([tk, th]) => { try { if (tk && !sessionStorage.getItem("seeded")){ localStorage.setItem("hp-token", tk); sessionStorage.setItem("seeded", "1"); } localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); localStorage.setItem("hy-ftour", "1"); localStorage.setItem("hy-applast", "9"); localStorage.setItem("hy-theme", th); } catch(e){}
      window.__shared = []; navigator.share = d => { window.__shared.push(d); return Promise.resolve(); }; }, [n ? tok[n] : null, opt.theme || "dark"]);
    await p.goto(SITE + (opt.at || "/#activities")); await p.waitForFunction(() => !document.getElementById("splash"), null, {timeout: 15000}); await p.waitForTimeout(1300);
    const o = phones[n + (opt.k || "")] = {p, ctx, errs, n};
    o.tap = async s => { await p.locator(s).first().click({timeout: 6000}); await p.waitForTimeout(450); };
    o.has = s => p.locator(s).first().isVisible(); o.txt = s => p.locator(s).first().innerText({timeout: 4000}).catch(() => "");
    o.close = async () => { const x = p.locator(".back:not(.out)"); if (await x.count()){ await p.keyboard.press("Escape"); await p.waitForTimeout(450); } };
    o.acts = async () => { await o.close(); await p.evaluate(() => { const b = document.querySelector('#tabbar [data-tab="activities"]'); b.click(); }); await p.waitForTimeout(250); if (await p.locator('.pane:not(.off) [data-act="back"]').count()) await p.evaluate(() => document.querySelector('#tabbar [data-tab="activities"]').click()); await p.waitForTimeout(500); };
    o.seg = async k => { await o.tap('.pane:not(.off) [data-act="cmseg"][data-k="' + k + '"]'); await p.waitForTimeout(500); };
    return o;
  }
  // nothing runs off the side, every button is at least 44 points tall or wide enough to tap, nothing says undefined, NaN or crew
  const seen = [];
  async function look(o, name){
    const r = await o.p.evaluate(() => { const W = innerWidth, top = document.querySelector(".cm-join") || document.querySelector(".back:not(.out) .sheet") || document.querySelector(".pane:not(.off)"), out = [], small = [];
      top.querySelectorAll("*").forEach(e => { if (e.closest("svg") && e.tagName !== "svg") return; const b = e.getBoundingClientRect(); if (!b.width || !b.height) return; const c = e.closest(".cm-pick,.leaflet-container,.afilt"); if ((b.right > W + 1 || b.left < -1) && !c) out.push(e.className || e.tagName);
        if (e.matches("[class*=cm-] button, button[class*=cm-], .cms button, .cms a.btn") && (b.height < 43.5 && b.width < 200) && !e.matches(".inl") && b.height > 0) small.push((e.dataset.act || e.className) + " " + Math.round(b.width) + "x" + Math.round(b.height)); });
      return {out: [...new Set(out)].slice(0, 6), small: [...new Set(small)].slice(0, 6), text: top.innerText}; });
    t(!r.out.length, name + ": nothing runs off the side", r.out.join(" | ")); t(!r.small.length, name + ": every button is big enough to tap", r.small.join(" | "));
    const st = await o.p.evaluate(strayBoxes); t(!st.length, name + ": every box stays inside its row, its sheet and the button's width", st.slice(0, 6).join(" | "));
    const w = (/undefined|NaN|\[object/.exec(r.text) || /\bcrews?\b/i.exec(r.text)); t(!w, name + ": no broken or old words", w && r.text.slice(Math.max(0, w.index - 40), w.index + 60)); seen.push(r.text);
    if (SHOTS){ fs.mkdirSync(SHOTS, {recursive: true}); const th = await o.p.evaluate(() => document.documentElement.dataset.theme); await o.p.screenshot({path: path.join(SHOTS, name.replace(/[^a-z0-9]+/gi, "-") + "-" + th + ".png")});
      if (!o.k){ await o.p.evaluate(x => { document.documentElement.dataset.theme = x; }, th === "dark" ? "light" : "dark"); await o.p.waitForTimeout(120); await o.p.screenshot({path: path.join(SHOTS, name.replace(/[^a-z0-9]+/gi, "-") + "-" + (th === "dark" ? "light" : "dark") + ".png")}); await o.p.evaluate(x => { document.documentElement.dataset.theme = x; }, th); } }
  }
  const S = '.back:not(.out) .sheet ', A = '.pane:not(.off) ';

  /* 1. an app on an older server: exactly the Activities tab as it was */
  { const o = await phone("ann", {old: true, k: "old"}); t(!(await o.p.locator(".cm-seg").count()) && await o.has(A + ".a6"), "server without community: no switch, the feed as before"); t(!(await o.p.locator(A + ".cm-foot").count()), "and no share lines"); await o.ctx.close(); }

  /* 2. someone new: calm */
  const ann = await phone("ann");
  t(await ann.has(A + ".cm-seg") && !(await ann.p.locator(A + ".cm-foot").count()) && !(await ann.p.locator(A + "[data-act=crewopen]").count()), "no friends, no clubs: the feed is the same, plus You | Friends"); await look(ann, "1 You, new");
  await ann.seg("friends"); t(/Train with people you know/.test(await ann.txt(A + ".cm-empty")) && !(await ann.p.locator(A + ".cm-pills").count()), "Friends starts with one card: invite a friend, or a club"); await look(ann, "2 Friends, new");
  await ann.tap(A + '[data-act="cminvite"]'); t(/Nothing is shared until/.test(await ann.txt(S)), "inviting first asks for a name and username"); await look(ann, "3 Create a profile");
  await ann.p.fill(S + '[data-f="handle"]', "a"); await ann.tap(S + '[data-act="cmprofsave"]'); await ann.p.waitForTimeout(500);
  t(await ann.has(S + ".err") && await ann.p.inputValue(S + '[data-f="handle"]') === "a", "a username that won't do says why and keeps what was typed");
  await ann.p.fill(S + '[data-f="handle"]', "ann_runs"); await ann.tap(S + '[data-act="cmprofsave"]'); await ann.p.waitForSelector(".cm-qr svg", {timeout: 8000});
  t(true, "then goes straight on to the invite"); await look(ann, "4 Invite a friend");
  const link = "https://app.milesetapp.com/j/" + (/\/j\/([A-Z0-9]{8})/.exec(await ann.txt(S)) || [])[1]; await ann.tap(S + '[data-act="cmsend"]');
  t((await ann.p.evaluate(() => window.__shared.map(x => x.text).join())).includes(link), "Share link sends that link", link); await ann.close();
  { // the QR code reads back as the link: undo the mask, read the bytes in order
    const M = await ann.p.evaluate(l => window.__t.cmQr(l), link), N = 29, fn = (r, c) => (r < 9 && c < 9) || (r < 9 && c > N - 9) || (r > N - 9 && c < 9) || r === 6 || c === 6 || (Math.abs(r - 22) < 3 && Math.abs(c - 22) < 3), bits = [];
    for (let c = N - 1, up = true; c > 0; c -= 2, up = !up){ if (c === 6) c = 5; for (let i = 0; i < N; i++){ const r = up ? N - 1 - i : i; for (const x of [c, c - 1]) if (!fn(r, x)) bits.push(M[r][x] ^ ((r + x) % 2 === 0 ? 1 : 0)); } }
    const by = (at, n) => parseInt(bits.slice(at, at + n).join(""), 2), n = by(4, 8); t(by(0, 4) === 4 && Buffer.from(Array.from({length: n}, (_, i) => by(12 + i * 8, 8))).toString() === link, "the QR code reads back as the link"); }

  /* 3. a friend signs in from the link; the crew they were already in is there as a club, with its members */
  const dawn = (await call("cat", "POST", "/api/crews", {name: "Dawn Patrol", nickname: "Kit", metric: "workouts"})).crews[0]; await call("ben", "POST", "/api/crews/join", {code: dawn.code, nickname: "Benny"});
  await C("ben", "/profile", {name: "Ben Okafor", handle: "ben_lifts", focus: "both"});
  await C("ben", "/medals", {friends: true});
  const ben = await phone("ben", {at: "/j/x".slice(0, 1) + "?join=" + link.split("/").pop()}); await ben.p.waitForSelector(".cm-join", {timeout: 12000});
  t(/Ann Rivera/.test(await ben.txt(".cm-join")) && /Be friends with Ann/.test(await ben.txt(".cm-join")) && !/join=/.test(ben.p.url()), "opening the link shows who it's from, and the code leaves the address"); await look(ben, "5 Friend link");
  await ben.tap('[data-act="cmjointap"]'); await ben.p.waitForTimeout(900); t((await C("ann", "")).friends === 1 && await ben.has(A + ".cm-seg"), "one tap and they're friends");
  t(!(await ben.p.evaluate(() => localStorage.getItem("hy-join"))), "the link isn't kept afterwards");

  t(/Dawn Patrol/.test(await ben.txt(A + ".cm-pills")), "a crew from before is a club inside Friends"); await ben.tap(A + '[data-act="crewopen"]'); await ben.p.waitForTimeout(800); { const x = await ben.txt(A + ".view"); t(/2 members/.test(x) && /Kit/.test(x) && /Benny \(you\)/.test(x), "with the same members and nicknames", x); } await ben.tap(A + '[data-act="back"]'); await ben.seg("you"); t(!/club|crew/i.test(await ben.txt(A + ".view")), "and no second clubs section under your own workouts"); await ben.seg("friends");

  /* 4. sharing: only what's allowed, only when asked */
  await ann.acts(); await ann.seg("you"); await ann.p.evaluate(() => document.querySelector('#tabbar [data-tab="today"]').click()); await ann.p.waitForTimeout(300); await ann.p.reload(); await ann.p.waitForTimeout(2600); await ann.acts();
  t(await ann.p.locator(A + '.a6[data-id="uiannr1"] [data-act="cmshare"]').count() === 1 && await ann.p.locator(A + '.a6[data-id="uiannst"] .cm-foot').count() === 0, "a Garmin run can be shared; the Strava one shows nothing");
  await look(ann, "6 You, with a profile"); await ann.tap(A + '.a6[data-id="uiannr1"] [data-act="cmshare"]');
  t(!(await ann.p.isChecked(S + '[data-f="detail"]')) && /start and finish is hidden/.test(await ann.txt(S)), "the map is off until switched on"); await look(ann, "7 Share a run");
  await ann.p.check(S + '[data-f="detail"]'); await ann.tap(S + '[data-act="cmsharego"]'); await ann.p.waitForTimeout(700); t(/Shared with friends/.test(await ann.txt(A + '.a6[data-id="uiannr1"] .cm-foot')), "the card says it's shared", await ann.txt(A + '.a6[data-id="uiannr1"] .cm-foot'));
  await ann.tap(A + '.a6[data-id="uiannl1"] [data-act="cmshare"]'); t(/Show my lifts/.test(await ann.txt(S)), "a lift asks about lifts, not a map"); await ann.p.check(S + '[data-f="detail"]'); await ann.tap(S + '[data-act="cmsharego"]'); await ann.p.waitForTimeout(600);
  await C("ben", "/share", {activity: "uibenr1", detail: true, clubs: []}); await C("ben", "/share", {activity: "uibenl1", detail: true, clubs: []});
  if (FACES){ const f = fs.readdirSync(FACES).filter(x => /\.jpg$/.test(x)).sort(); if (f[1]){ const {data} = await ben.p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement("canvas"); c.width = c.height = 400; c.getContext("2d").drawImage(i, 0, 0, 400, 400); return {data: c.toDataURL("image/jpeg", .8).split(",")[1]}; }, "data:image/jpeg;base64," + fs.readFileSync(path.join(FACES, f[1])).toString("base64")); await C("ben", "/photo", {data}); } }

  /* 5. the friends feed */
  await ann.seg("friends"); await ann.p.waitForTimeout(1200); t(await ann.p.locator(A + ".cm-post").count() === 2 && /Easy river run/.test(await ann.txt(A + ".cm-post")) && await ann.has(A + ".cm-map polyline"), "Friends shows Ben's two workouts with the route he chose to show"); await look(ann, "8 Friends");
  const st = () => ann.p.evaluate(() => [...document.querySelectorAll(".pane:not(.off) .cm-post")].map(x => x.offsetTop + "/" + x.offsetHeight).join()), s1 = await st(); await ann.tap(A + '[data-act="cmkudos"]'); await ann.p.waitForTimeout(400); const s2 = await st();
  t(await ann.p.getAttribute(A + '[data-act="cmkudos"]', "aria-pressed") === "true" && s1 === s2, "kudos lights up and nothing moves", s1 + " " + s2);
  await ben.acts(); await ben.seg("friends"); await ben.p.waitForTimeout(900); t(!/147|bpm/.test(await ben.txt(A + ".view")), "Ben never sees Ann's heart rate"); await ben.seg("you"); await ben.p.waitForTimeout(300);

  /* 5b. comments: under kudos, one sheet, friends only */
  { const post = A + '.cm-post:has-text("Easy river run") ', sid = (await C("ann", "/feed")).posts.find(p => p.title === "Easy river run").sid; await ann.acts(); await ann.seg("friends"); await ann.p.waitForTimeout(500);
    t(/Comment/.test(await ann.txt(post + '[data-act="cmtalk"]')) && !(await ann.p.locator(A + ".cm-last").count()), "a friend's workout has Comment beside Kudos, and nothing else yet"); await ann.tap(post + '[data-act="cmtalk"]'); await ann.p.waitForSelector(S + "#cm-cq", {timeout: 6000});
    t(/No comments yet/.test(await ann.txt(S)) && /Ben and their friends can read this/.test(await ann.txt(S)) && await ann.p.isDisabled(S + "#cm-cf .btn"), "the empty sheet says who can read it; Send waits for words"); await look(ann, "47 Comments, none yet");
    await ann.p.fill(S + "#cm-cq", "look at www.spam.example"); await ann.tap(S + "#cm-cf .btn"); await ann.p.waitForTimeout(400); t(/Links can't go/.test(await ann.txt(S + ".err")) && await ann.p.inputValue(S + "#cm-cq") === "look at www.spam.example", "a comment that won't do says why and stays in the box"); await look(ann, "48 Comment refused");
    await ann.p.fill(S + "#cm-cq", "Strong finish on that hill."); await ann.p.press(S + "#cm-cq", "Enter"); await ann.p.waitForTimeout(700); t(await ann.p.locator(S + ".cm-c1").count() === 1 && await ann.p.inputValue(S + "#cm-cq") === "" && await ann.p.evaluate(() => document.activeElement && document.activeElement.id === "cm-cq") && !(await ann.p.locator(S + ".err").count()), "sent: it's in the list, the box is empty and still has the keyboard");
    await C("ben", "/comment", {sid, text: "Thanks! Legs were cooked by mile 4."}); await C("ann", "/comment", {sid, text: "Didn't look like it. Same route Saturday?"}); await ann.close(); const card = await ann.txt(post); t(/1 comment/.test(card) && /You Strong finish/.test(card), "the card has the count and the newest one", card);
    await ann.p.evaluate(x => { location.hash = "#post=" + x; }, sid); await ann.p.waitForSelector(S + ".cm-c1", {timeout: 8000}); await ann.p.waitForTimeout(500); t(await ann.p.locator(S + ".cm-c1").count() === 3 && await ann.p.getAttribute(A + '[data-act="cmseg"][data-k="friends"]', "aria-selected") === "true", "tapping the notification opens Friends with those comments on top"); await look(ann, "49 Comments");
    { for (let i = 0; i < 9; i++) await C("ben", "/comment", {sid, text: "Line " + i + " of a long chat."}); await ann.close(); await ann.tap(post + '[data-act="cmtalk"]'); await ann.p.waitForSelector(S + ".cm-c1"); await ann.p.setViewportSize({width: 393, height: 480}); await ann.p.waitForTimeout(500);   // about what the keyboard leaves
      const k = await ann.p.evaluate(() => { const l = document.querySelector(".back:not(.out) .cm-talk"), b = l.getBoundingClientRect(), c = document.querySelector("#cm-cf").getBoundingClientRect(), last = l.lastElementChild.getBoundingClientRect(); return {ok: c.bottom <= innerHeight && c.top >= b.bottom - 1 && b.height > 100 && l.scrollHeight > l.clientHeight, end: last.bottom <= b.bottom + 12, b: [b.top, b.bottom, c.top, c.bottom, last.bottom]}; }); t(k.ok && k.end, "with the keyboard up, the box stays above it and the newest comment is in view", JSON.stringify(k)); if (SHOTS) await ann.p.screenshot({path: path.join(SHOTS, "56-keyboard.png")});
      await ann.p.setViewportSize({width: 393, height: 852}); for (const c of (await C("ben", "/comments", {sid})).items) if (/^Line/.test(c.text)) await C("ben", "/comment-delete", {id: c.id}); await ann.close(); await ann.tap(post + '[data-act="cmtalk"]'); await ann.p.waitForSelector(S + ".cm-c1"); }
    await ann.tap(S + '.cm-c1:has-text("cooked") [data-act="cmtalkmenu"]'); t(/Report/.test(await ann.txt(S)) && /Block Ben/.test(await ann.txt(S)) && !/Delete/.test(await ann.txt(S)), "someone else's comment: Report and Block"); await look(ann, "50 Comment menu"); await ann.tap(S + '[data-act="cmreport"]'); await look(ann, "51 Report a comment"); await ann.close();
    await ann.tap(post + '[data-act="cmtalk"]'); await ann.p.waitForSelector(S + ".cm-c1"); await ann.tap(S + '.cm-c1:has-text("Saturday") [data-act="cmtalkmenu"]'); await look(ann, "52 My comment"); await ann.tap(S + '[data-act="cmtalkdel"]'); await ann.p.waitForTimeout(900); t(await ann.p.locator(S + ".cm-c1").count() === 2, "your own: Delete, then back in the list without it"); await ann.close(); t(/2 comments/.test(await ann.txt(post)) && /Ben Thanks!/.test(await ann.txt(post)), "and the card follows", await ann.txt(post)); await ann.p.locator(post).first().scrollIntoViewIfNeeded(); await look(ann, "53 Friends with comments");
    const mineSid = (await C("ann", "/shared")).shared.find(x => x.activity === "uiannr1").sid; await C("ben", "/comment", {sid: mineSid, text: "That bridge loop looks fun."}); await C("ben", "/kudos", {sid: mineSid}); await ann.p.reload(); await ann.p.waitForTimeout(2600); await ann.acts(); await ann.seg("you"); const f = A + '.a6[data-id="uiannr1"] '; t(await ann.p.locator(f + '[data-act="cmtalk"]').count() === 1 && /1 kudos/.test(await ann.txt(f + ".cm-foot")), "your own card shows how many wrote", await ann.txt(f + ".cm-foot")); await look(ann, "54 You, with a comment");
    await ann.tap(f + '[data-act="cmtalk"]'); await ann.p.waitForSelector(S + ".cm-c1"); t(/Your friends can read this/.test(await ann.txt(S)), "it opens the sheet, not the workout"); await ann.tap(S + '[data-act="cmtalkmenu"]'); t(/Delete/.test(await ann.txt(S)) && /Report/.test(await ann.txt(S)), "on your workout you can delete anyone's"); await ann.close(); await ann.seg("friends"); await ann.p.waitForTimeout(600); }

  /* 6. profile, medals, friends */
  await ann.tap(A + '.cm-post [data-act="cmperson"]'); await ann.p.waitForTimeout(900); t(/Ben Okafor/.test(await ann.txt(A + ".cm-pf")) && /135 lb|Bench/i.test(await ann.txt(A + ".cm-shelf")), "a friend's profile has their medals"); await look(ann, "9 Friend profile");
  await ann.tap(A + '[data-act="cmpmenu"]'); await look(ann, "10 Friend menu"); await ann.tap(S + '[data-act="cmreport"]'); if (await ann.has(S + '[data-act="cmwhat"]')){ await look(ann, "11a What to report"); await ann.tap(S + '[data-act="cmwhat"][data-k="photo"]'); }
  t(await ann.p.locator(S + '[data-act="cmreportgo"]').isDisabled(), "Report waits for a reason"); await ann.tap(S + '[data-act="cmpick"][data-k="fake"]'); await look(ann, "11 Report"); await ann.close();
  await ann.tap(A + '[data-act="back"]'); await ann.tap(A + ".cm-meb"); await ann.p.waitForTimeout(900); const own = await ann.txt(A + ".view"); t(/@ann_runs/.test(own) && /1\s*friend/.test(own) && /Medals/.test(own) && /Last 8 weeks/.test(own), "your own profile", own.slice(0, 200)); await look(ann, "12 My profile");
  if (await ann.has(A + '[data-scr="medals"]')){ await ann.tap(A + '[data-scr="medals"]'); await look(ann, "13 Medals"); await ann.tap(A + '[data-act="back"]'); }
  await ann.tap(A + '.cm-tr [data-act="cmprof"]'); await look(ann, "14 Edit profile"); t(await ann.p.isChecked(S + '[data-f="comments"]'), "Friends can comment is on to start"); await ann.p.uncheck(S + '[data-f="comments"]'); await ann.tap(S + '[data-act="cmprofsave"]'); await ann.p.waitForTimeout(1200); t((await C("ann", "")).comments === false && !(await ann.p.locator(A + '.cm-post [data-act="cmtalk"]').count()), "switched off: no comments on your workouts"); await C("ann", "/comments-on", {on: true}); await ann.tap(A + '.cm-tr [data-act="cmprof"]'); await ann.tap(S + '[data-act="cmphoto"]'); await look(ann, "15 Photo");
  { const jpg = await ann.p.evaluate(() => { const c = document.createElement("canvas"); c.width = 900; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#886655"; g.fillRect(0, 0, 900, 600); return c.toDataURL("image/jpeg").split(",")[1]; });
    const f = FACES && fs.readdirSync(FACES).filter(x => /\.jpg$/.test(x)).sort()[0]; await ann.p.setInputFiles("#cm-photo", {name: "me.jpg", mimeType: "image/jpeg", buffer: f ? fs.readFileSync(path.join(FACES, f)) : Buffer.from(jpg, "base64")}); await ann.p.waitForSelector(S + ".cm-av img", {timeout: 9000}); t(!!(await C("ann", "")).photo, "a photo picked on the phone is checked and shown"); await look(ann, "16 Photo set"); await ann.close(); }
  await ann.tap(A + '.cm-cnt [data-scr="friends"]'); await ann.p.waitForTimeout(700); await look(ann, "17 Friends list"); t(/Ben Okafor/.test(await ann.txt(A + ".view")), "the friends list");
  await ann.tap(A + '[data-act="cmblocked"]'); await ann.p.waitForTimeout(400); t(/Nobody/.test(await ann.txt(S)), "the blocked list"); await ann.close();

  /* 7. a request comes in */
  await C("cat", "/profile", {name: "Cat Lindqvist", handle: "cat_rows", focus: "run"}); await C("cat", "/friend", {handle: "ann_runs", do: "add"});
  await ann.acts(); await ann.p.evaluate(() => { location.hash = "#go=friends"; }); await ann.p.waitForTimeout(1500); t(await ann.p.getAttribute(A + '[data-act="cmseg"][data-k="friends"]', "aria-selected") === "true" && /Cat Lindqvist/.test(await ann.txt(A + ".cm-card")), "tapping the notification opens Friends, with the request on top"); await look(ann, "18 A friend request");
  await ann.tap(A + '[data-act="cmfr"][data-do="accept"]'); await ann.p.waitForTimeout(900); t((await C("ann", "")).friends === 2, "Accept");
  await ann.tap(A + '[data-act="cmadd"]'); await look(ann, "19 Add"); await ann.tap(S + '[data-act="cmfind"]'); await ann.p.fill(S + '[data-f="handle"]', "nobody_here"); await ann.tap(S + '[data-act="cmfindgo"]'); await ann.p.waitForTimeout(400); t(await ann.has(S + ".err"), "a username nobody has says so"); await look(ann, "20 Find"); await ann.close();

  /* 8. train together */
  { const T = await ann.p.evaluate(() => 0); void T; await ann.p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await ann.p.waitForTimeout(900);
    const opened = await ann.p.evaluate(d => { const e = document.querySelector('.pane:not(.off) [data-act="pdsopen"][data-date="' + d + '"]'); if (e) e.click(); return e && e.dataset.act; }, day(1)); await ann.p.waitForTimeout(700);
    t(!!opened && await ann.has(S + '[data-act="cmask"]'), "a day in the plan has Add a friend", opened); await look(ann, "21 Day");
    await ann.tap(S + '[data-act="cmask"]'); await ann.p.waitForTimeout(500); await ann.tap(S + '.cm-pick [data-k="ben_lifts"]'); await ann.p.fill(S + '[data-f="place"]', "Hains Point lot"); await look(ann, "22 Train with a friend"); await ann.tap(S + '[data-act="cmaskgo"]'); await ann.p.waitForTimeout(1300);
    t(/Waiting for Ben/.test(await ann.txt(S)), "the day shows who you asked", await ann.txt(S)); await look(ann, "23 Day, waiting"); await ann.close();
    await ben.p.evaluate(() => { location.hash = "#go=friends"; }); await ben.p.waitForTimeout(1600); const inv = await ben.txt(A + ".cm-inv"); t(/Ann invited you/.test(inv) && /Your plan that day/.test(inv) && /Hains Point lot/.test(inv), "Ben gets the invite beside his own plan", inv); await look(ben, "24 Train invite");
    await ben.tap(A + '[data-act="cmans"][data-yes="1"]'); await ben.p.waitForTimeout(900); t((await C("ann", "/train")).trains[0].status === "yes" && !(await ben.p.locator(A + ".cm-inv").count()), "I'm in");
    await ann.p.evaluate(() => { location.hash = "#go=friends"; }); await ann.p.waitForTimeout(1500); await ann.p.evaluate(() => document.querySelector('#tabbar [data-tab="plan"]').click()); await ann.p.waitForTimeout(700); await ann.p.evaluate(d => document.querySelector('.pane:not(.off) [data-act="pdsopen"][data-date="' + d + '"]').click(), day(1)); await ann.p.waitForTimeout(700);
    t(/With Ben/.test(await ann.txt(S + ".cm-with")), "and Ann's day says With Ben", await ann.txt(S)); await look(ann, "25 Day, with Ben"); await ann.tap(S + ".cm-with"); await look(ann, "26 Train details"); await ann.close(); }

  /* 9. same race */
  { await C("ben", "/race", {on: true}); const open = async () => { await ann.p.evaluate(d => { const e = document.querySelector('.pane:not(.off) [data-act="pdsopen"][data-date="' + d + '"], .pane:not(.off) [data-act][data-date="' + d + '"]'); if (e) e.click(); }, day(61)); await ann.p.waitForTimeout(1300); };
    await ann.p.evaluate(() => { const w = [...document.querySelectorAll('.pane:not(.off) [data-act="calmonth"], .pane:not(.off) [data-scr="cal"]')][0]; if (w) w.click(); }); await ann.p.waitForTimeout(600); await open(); let ok = await ann.has(".cm-race");
    for (let i = 0; !ok && i < 3; i++){ await ann.p.evaluate(() => { const n = document.querySelector('[data-act="calnext"],[data-act="calm"][data-n="1"],[aria-label="Next month"]'); if (n) n.click(); }); await ann.p.waitForTimeout(500); await open(); ok = await ann.has(".cm-race"); }
    t(ok, "race day in the plan has Show friends I'm racing this", ok ? null : await ann.txt(A + ".view")); if (ok){ t(!(await ann.p.isChecked("[data-cmrace]")), "off to start"); await ann.p.locator("[data-cmrace]").first().scrollIntoViewIfNeeded(); await look(ann, "27 Race day, off"); await ann.p.locator("[data-cmrace]").first().click(); await ann.p.waitForTimeout(1500); }
    await ann.close(); const r = await C("ann", "/race"); t(r.on === true && r.friends.length === 1, "switched on, it finds Ben in the same race", JSON.stringify(r)); await ann.acts(); await ann.p.evaluate(() => { location.hash = "#go=friends"; }); await ann.p.waitForTimeout(1200); await ann.tap(A + '.cm-post [data-act="cmperson"]'); await ann.p.waitForTimeout(1200);
    t(/to Richmond Half/i.test(await ann.txt(A + ".cm-days")), "Ben's profile counts down to the race", await ann.txt(A + ".view")); await look(ann, "28 Same race"); await ann.tap(A + '.cm-days [data-act="cmcheer"]'); await ann.p.waitForTimeout(500); t(/Cheered/.test(await ann.txt(A + ".cm-days")), "Cheer"); }

  /* 10. a run club */
  await ann.acts(); await ann.seg("friends"); await ann.tap(A + '[data-act="cmadd"]'); await ann.tap(S + '[data-act="cmstart"]'); await ann.p.fill(S + '[data-f="name"]', "Sunday Long Run Club"); await ann.p.fill(S + '[data-f="about"]', "Easy miles, coffee after. All paces welcome."); await look(ann, "29 Start a club"); await ann.tap(S + '[data-act="cmstartgo"]'); await ann.p.waitForSelector(".cm-qr svg", {timeout: 9000}); await ann.p.waitForTimeout(500);
  await look(ann, "30 Club invite"); const code = /\/j\/([A-Z0-9]{6})\b/.exec(await ann.txt(S))[1]; await ann.close(); await ann.p.waitForTimeout(700); t(/Sunday Long Run Club/.test(await ann.txt(A + ".ibar-lt")) && /Set a weekly meetup/.test(await ann.txt(A + ".view")), "the club opens, and offers a weekly meetup"); await look(ann, "31 New club");
  await ann.tap(A + '[data-act="cmmeet"]'); await ann.tap(S + '[data-act="cmday"][data-k="6"]'); await ann.p.fill(S + '[data-f="place"]', "Lincoln Memorial steps"); await look(ann, "32 Weekly meetup"); await ann.tap(S + '[data-act="cmmeetgo"]'); await ann.p.waitForTimeout(700); t(/Sunday, 7:00 AM/.test(await ann.txt(A + ".cm-meet")) && /Lincoln Memorial/.test(await ann.txt(A + ".cm-meet")), "the meetup is on the club page");
  await ann.tap(A + '[data-act="cmgoing"]'); await ann.p.waitForTimeout(500); t(/You're going/.test(await ann.txt(A + ".cm-inv")) && /1 going/.test(await ann.txt(A + ".cm-inv")), "I'm going");
  { // a stranger opens the club link signed out: the page first, never where it meets or who is in it
    const o = await phone("", {k: "guest", at: "/?join=" + code + "&src=invite-club"}); await o.p.waitForSelector(".cm-join", {timeout: 12000}); const x = await o.txt(".cm-join"); t(/Sunday Long Run Club/.test(x) && /1 member/.test(x) && /Meets Sundays/.test(x) && !/Lincoln|Ann/.test(x), "signed out, a club link shows the club, not the place or the people", x); await look(o, "33 Club page before joining");
    await o.tap('[data-act="cmjointap"]'); t(!(await o.p.locator(".cm-join").count()) && await o.p.evaluate(() => JSON.parse(localStorage.getItem("hy-join")).code) === code, "Join leads to sign-up and remembers the club"); await o.p.evaluate(tk => localStorage.setItem("hp-token", tk), tok.cat); await o.p.goto(SITE + "/#today"); await o.p.waitForSelector(".cm-join", {timeout: 15000}); t(true, "once they have an account and a plan, the club comes back");
    await o.tap('[data-act="cmjointap"]'); await o.p.fill(S + '[data-f="nick"]', "Coach Cat"); await look(o, "34 Join nickname"); await o.tap(S + '[data-act="cmjoingo"]'); await o.p.waitForTimeout(1600); const y = await o.txt(A + ".view"); t(/Lincoln Memorial/.test(y) && /Coach Cat \(you\)/.test(y), "in the club: the place and the list", y); t(!o.errs.length, "no script errors (guest)", o.errs.join("\n")); await o.ctx.close(); }
  await call("ben", "POST", "/api/crews/join", {code, nickname: "Big Ben"}); await C("ann", "/share", {activity: "uiannr1", detail: true, clubs: [(await call("ann", "GET", "/api/crews")).crews?.[0]?.id].filter(Boolean)});
  await ann.p.reload(); await ann.p.waitForTimeout(2600); await ann.acts(); await ann.seg("friends"); await ann.tap(A + '.cm-pills [data-act="crewopen"]'); await ann.p.waitForTimeout(1300); await look(ann, "35 Club"); t(await ann.p.locator(A + ".cm-board li").count() === 3, "three members on this week's list");
  await ann.tap(A + '[data-act="cmclubmenu"]'); await look(ann, "36 Club menu"); await ann.tap(S + '[data-act="cmmembers"]'); await look(ann, "37 Members"); await ann.tap(S + '[data-act="cmmember"]'); await look(ann, "38 One member"); await ann.close(); await ann.tap(A + '[data-act="cmclubmenu"]'); await ann.tap(S + '[data-act="cmclubset"]'); await look(ann, "39 Edit club"); await ann.close();
  await ann.p.evaluate(() => { const y = document.querySelector('.pane:not(.off) .cm-h:last-of-type'); if (y) y.scrollIntoView(); }); await ann.tap(A + '[data-act="back"]'); await ann.p.waitForTimeout(400); t(await ann.has(A + ".cm-seg"), "Back returns to Friends");
  await ann.p.evaluate(() => document.querySelector('.pane:not(.off) [data-act="cmgo"][data-scr="crews"]') || 0);

  /* 11. the medal on the share card, and Run complete */
  { const px = await ann.p.evaluate(async () => { await window.__t.medals(); const a = window.__t.acts().find(x => x.id === "uiannr2"), b = window.__t.acts().find(x => x.id === "uiannst"); const at = async x => { const c = await window.__t.drawSticker(x, "card"), d = c.getContext("2d").getImageData(80, 780, 140, 140).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200) n++; return n; }; const c = await window.__t.drawSticker(a, "card"); window.__png = c.toDataURL("image/png"); return [await at(a), await at(b)]; });
    t(px[0] > 1000 && px[1] < 50, "the share card carries the medal that workout earned, and only that one", px.join()); if (SHOTS) fs.writeFileSync(path.join(SHOTS, "40-share-card.png"), Buffer.from((await ann.p.evaluate(() => window.__png)).split(",")[1], "base64")); }

  await ann.acts(); await ann.seg("you"); await ann.p.locator(A + '.a6[data-id="uiannr2"]').first().click({position: {x: 60, y: 20}}); await ann.p.waitForTimeout(700); await ann.tap('[data-act="ashare"]'); await ann.p.waitForTimeout(1500); await look(ann, "40 Share sheet"); await ann.close(); await ann.acts();

  /* 12. settings, reports for the owner, turning it off */
  await ann.p.evaluate(() => { location.hash = "#go=set-help"; }); await ann.p.waitForTimeout(700); await ann.tap(A + '[data-scr="set-terms"]'); t(/Friends and clubs/.test(await ann.p.evaluate(() => document.body.innerText)), "the terms say what isn't allowed");
  await C("ben", "/report", {handle: "ann_runs", photo: true, reason: "fake"}); { const s2 = (await C("ann", "/feed")).posts.find(p => p.title === "Easy river run").sid, c2 = (await C("ben", "/comments", {sid: s2})).items.find(c => !c.you); await C("ben", "/report", {comment: c2.id, reason: "hate"}); } const own2 = await phone("own"); await C("own", ""); await own2.p.evaluate(() => { location.hash = "#go=set-help"; }); await own2.p.waitForTimeout(800); const rp = own2.p.locator(A + '[data-scr="set-reports"]'); if (await rp.count()){ await rp.first().click(); await own2.p.waitForTimeout(1200); t(/Comment by Ann/.test(await own2.txt(A + ".view")) && /Strong finish/.test(await own2.txt(A + ".view")) && /Community reports/.test(await own2.txt(A + ".view")) && await own2.has(A + '[data-act="cmrev"][data-do="remove"]'), "the owner sees the reported photo, with Keep, Take down and Suspend", await own2.txt(A + ".view")); await look(own2, "41 Owner reports"); } else t(false, "Reported problems row for the owner", await own2.txt(A + ".view"));
  await ann.acts(); await ann.p.evaluate(() => { location.hash = "#go=friends"; }); await ann.p.waitForTimeout(900); await ann.tap(A + ".cm-meb"); await ann.p.waitForTimeout(700); await ann.tap(A + '.cm-tr [data-act="cmprof"]'); await ann.tap(S + '[data-act="cmoff"]'); await look(ann, "42 Turn off"); await ann.tap(S + '[data-act="askgo"]'); await ann.p.waitForTimeout(1000); t((await C("ann", "")).on === false && !(await C("ben", "/feed")).posts.length, "turning it off hides everything from friends"); await ann.p.waitForTimeout(300); await look(ann, "43 Off again");

  /* 13. narrow phone, large text */
  { const o = await phone("ben", {k: "w", w: 320, theme: "light"}); await o.p.evaluate(() => { document.documentElement.style.fontSize = "23px"; }); await o.seg("friends"); await o.p.waitForTimeout(900); await look(o, "44 Small phone large text"); await o.tap(A + ".cm-meb"); await o.p.waitForTimeout(800); await look(o, "45 Small phone profile"); await o.tap(A + '[data-act="back"]'); await o.tap(A + '.cm-pills [data-act="crewopen"]'); await o.p.waitForTimeout(1000); await look(o, "46 Small phone club"); await o.p.evaluate(x => { location.hash = "#post=" + x; }, (await C("ben", "/shared")).shared.find(x => x.activity === "uibenr1").sid); await o.p.waitForSelector(S + ".cm-c1", {timeout: 8000}); await o.p.waitForTimeout(400); await look(o, "55 Small phone comments"); }
  for (const k in phones) t(!phones[k].errs.length, "no script errors on " + (k || "guest") + "'s phone", phones[k].errs.join("\n"));
  const all = seen.join("\n"); t(!/—|→/.test(all.replace(/^—$/gm, "")) , "no long dashes or arrows in the wording", (/.{30}[—→].{30}/.exec(all) || [])[0]);
} catch(e){ t(false, "the test ran to the end", e.stack); if (SHOTS) for (const k in phones_()) await phones_()[k].p.screenshot({path: path.join(SHOTS, "zz-" + (k || "guest") + ".png")}).catch(() => {}); }
function phones_(){ return globalThis.__phones || {}; }
await stop(); console.log(bad ? bad + " failed" : "community ui: all checks passed"); process.exit(bad ? 1 : 0);
