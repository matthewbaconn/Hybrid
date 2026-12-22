// Log out, log back in: an answer that was still on its way when the member logged out belongs to the OLD session (Dec 22).
// Before the fix a late "session ended" (401) answer signed the member out of the session they had just started, and a late
// account answer could put the previous member's workouts on screen for the next one. Mocks the API in the browser (no live data). Checks:
//   - a late 401 for the old session leaves the new log-in alone
//   - a late account answer from member A never lands in member B's session on the same phone
//   - the new log-in runs its own sync; nothing stays marked busy
//   - a 401 for the CURRENT session still logs out and says so (that part must keep working)
//   - a screen redraw landing while a finger is on Log in never swallows the tap
//   cd api && node ../tests/late_reply.mjs   (serves this folder itself)
import {chromium} from "playwright";
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
import {fileURLToPath} from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
const PORT = 8127;
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  fs.readFile(path.join(root, p), (e, b) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); r.end(b); }); }).listen(PORT);
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };
const TOK = {a: "a".repeat(64), a2: "c".repeat(64), b: "b".repeat(64)}, today = new Date().toLocaleDateString("en-CA");
const meOf = k => { const n = k === "b" ? "Blake" : "Avery"; return {user: {id: "u-" + n, name: n + " Tester", email: n.toLowerCase() + "@t.test", terms_at: "2026-11-01T10:00:00Z", created: "2026-11-01T10:00:00Z"},
  profile: {name: n, goal: "fitness", level: "intermediate", days: 4, longDay: 6, weight: 170, height: 70, age: 30, sex: "m", start: "2026-12-07", mpw: 15},
  activities: [{id: "w-" + n, source: "manual", date: today, type: "run", name: n + "'s own run", mi: 3, minutes: 30}],
  done: [], features: {}, settings: {onb: {done: "2026-11-02"}}, strava: {available: true, connected: k !== "b"}, garmin: {available: true, connected: false}, push: {devices: 0}}; };
const b = await chromium.launch();
async function open(google){
  const ctx = await b.newContext({viewport: {width: 390, height: 844}, serviceWorkers: "block"}), p = await ctx.newPage(), held = [], S = {next: "a", syncs: 0, logins: 0, google, dead: new Set()};
  p.on("pageerror", e => t(false, "page error: " + e.message));
  await ctx.addInitScript(() => { try { localStorage.setItem("hy-new", "9999"); localStorage.setItem("hy-nonew", "1"); localStorage.setItem("hy-nask", String(Date.now())); } catch(e){} });
  await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo|accounts\.google/, r => r.abort());
  await p.route(/hybrid-api\.hybridapp\.workers\.dev/, async r => { const u = new URL(r.request().url()).pathname, m = r.request().method();
    const tk = (r.request().headers().authorization || "").slice(7), who = Object.keys(TOK).find(k => TOK[k] === tk);
    if (u === "/api/strava/sync") S.syncs++;
    if (S.hold && u === S.hold){ S.hold = null; return new Promise(ok => held.push((status, json) => ok(r.fulfill({status, json})))); }   // still on its way until the test lets it land
    if (u === "/api/login") S.logins++;
    if (u === "/api/login") return r.fulfill({json: {token: TOK[S.next], user: meOf(S.next).user}});
    if (u === "/api/logout"){ S.dead.add(who); return r.fulfill({json: {ok: true}}); }
    if (who && S.dead.has(who)) return r.fulfill({status: 401, json: {error: "Your session ended. Please log in again."}});
    if (u === "/api/auth/google/config"){ if (S.google) return new Promise(ok => { S.google = () => ok(r.fulfill({json: {client_id: "x.apps.googleusercontent.com"}})); }); return r.fulfill({json: {client_id: null}}); }
    if (u === "/api/me") return r.fulfill({json: meOf(who)});
    return r.fulfill({json: u === "/api/founding" ? {left: 80, max: 100, members: 20} : {}}); });
  await p.goto("http://localhost:" + PORT + "/?test=1");
  await p.waitForSelector('[data-act="authlogin"]', {timeout: 8000});
  const act = a => p.evaluate(a => { const x = document.createElement("button"); x.dataset.act = a; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, a);
  const login = async k => { S.next = k; await act("authlogin"); await p.fill("#a-email", (k === "b" ? "blake" : "avery") + "@t.test"); await p.fill("#a-pass", "Test-Pass-12345"); await p.click('#authform [type="submit"]'); await p.waitForSelector("#tabbar", {state: "visible", timeout: 8000}); };
  const logout = async () => { await act("logoutgo"); await p.waitForSelector(".welcome h1", {timeout: 8000}); };
  return {p, ctx, S, held, login, logout};
}
const until = async f => { for (let i = 0; i < 80 && !f(); i++) await new Promise(r => setTimeout(r, 50)); return !!f(); };
const inside = p => p.evaluate(() => { const b = document.querySelector("#tabbar"); return !!b && b.offsetParent !== null || !!b && !b.hidden && b.getBoundingClientRect().height > 0; });

{ const {p, ctx, S, held, login, logout} = await open();   // logging in starts a Strava sync; it is still on its way when they log out
  S.hold = "/api/strava/sync"; await login("a"); t(await until(() => held.length), "a sync is on its way when the member logs out");
  await logout(); await login("a2");
  await held[0](401, {error: "Your session ended. Please log in again."}); await p.waitForTimeout(700);
  t(await inside(p) && !(await p.$(".welcome h1")), "its late \"session ended\" answer leaves the new log-in alone");
  t(S.syncs === 2, "the new log-in runs its own sync (the dropped one doesn't leave it marked busy)");
  t(await p.evaluate(x => localStorage.getItem("hp-token") === x, TOK.a2), "and the new session is still kept on the phone");
  await ctx.close(); }
{ const {p, ctx, S, held, login, logout} = await open();   // the account read that follows a sync, held back until someone else is logged in
  S.hold = "/api/strava/sync"; await login("a"); await until(() => held.length); S.hold = "/api/me"; await held[0](200, {synced: 1});
  t(await until(() => held.length > 1), "an account read is on its way when member A logs out");
  await logout(); await login("b"); await held[1](200, meOf("a")); await p.waitForTimeout(700);
  await p.click('#tabbar [data-tab="activities"]'); await p.waitForTimeout(500); const txt = await p.innerText("#app");
  t(/Blake's own run/.test(txt) && !/Avery's own run/.test(txt), "member B sees only their own workouts, never member A's");
  await ctx.close(); }
{ const {p, ctx, S, held, login} = await open();   // the other way round must still work
  S.hold = "/api/strava/sync"; await login("a"); await until(() => held.length); await held[0](401, {error: "Your session ended. Please log in again."});
  await p.waitForSelector(".welcome h1", {timeout: 5000}).catch(() => {});
  t(!!(await p.$(".welcome h1")) && /session ended/i.test(await p.innerText("body")), "a session that really ended still logs out and says so");
  await ctx.close(); }
{ const {p, ctx, S} = await open(true);   // Google's answer redraws the log-in screen while a finger is on Log in: the tap must still count, once
  await p.click('[data-act="authlogin"]'); await p.fill("#a-email", "avery@t.test"); await p.fill("#a-pass", "Test-Pass-12345");
  const sub = p.locator('#authform [type="submit"]'); let bx = null;   // the log-in sheet slides up: aim once it has stopped moving
  for (let i = 0; i < 40; i++){ const nb = await sub.boundingBox(); if (bx && nb && nb.y === bx.y && nb.x === bx.x) break; bx = nb; await p.waitForTimeout(60); } await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); await p.mouse.down(); S.google(); await p.waitForTimeout(150); await p.mouse.up();
  await p.waitForSelector("#tabbar", {state: "visible", timeout: 5000}).catch(() => {});
  t(S.logins === 1 && await inside(p), "a tap on Log in counts even when the screen redraws under the finger (" + S.logins + " log-in sent)");
  await ctx.close(); }
{ const {p, ctx, S} = await open(true);   // and the button still appears for someone who isn't pressing anything, with what they typed kept
  await p.click('[data-act="authlogin"]'); await p.fill("#a-email", "avery@t.test"); S.google(); await p.waitForSelector("#gbtn", {timeout: 3000}).catch(() => {});
  t(!!(await p.$("#gbtn")) && (await p.inputValue("#a-email")) === "avery@t.test", "Google's button still appears and the typed email stays");
  await ctx.close(); }
await b.close(); srv.close(); console.log(bad ? bad + " FAILED" : "all passed"); process.exit(bad ? 1 : 0);
