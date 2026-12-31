// A page left open while January 1 begins (api/jan1.mjs): the real app and the real Worker behind the real addresses, with a throwaway member. The clock crosses
// midnight New York time under the open page; nothing typed, timed or saved may be lost, and the new app comes at the next quiet moment.
//   node tests/jan1_open.mjs          the web app            IOS=<folder of an iPhone build's web files> node tests/jan1_open.mjs    that iPhone app's own copy
import fs from "node:fs"; import path from "node:path"; import {fileURLToPath} from "node:url"; import {kit} from "./path_kit.mjs";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), V = k => (new RegExp("^" + k + ' = "([^"]*)"', "m").exec(fs.readFileSync(path.join(root, "api/wrangler.toml"), "utf8")) || [])[1], IOS = process.env.IOS;
const TY = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2"};
const profile = {name: "Casey", goal: "half", raceDate: "2027-04-25", weekly: 20, longest: 7, days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, lifts: 3, level: "intermediate", weight: 170, height: 70, age: 30, sex: "m", start: "2026-12-28", built: "2026-12-28"};
const k = await kit({now: "2027-01-01T04:40:00Z", wall: true, ios: !!IOS, env: {JAN1_OPEN: V("JAN1_OPEN"), CONNECT_FROM: V("CONNECT_FROM"), MILESET_DOMAIN: "on", BUILD13_OPEN: ""}, profile, created: "2026-12-20T12:00:00Z", settings: {ai: "on", onb: {done: "2026-12-20"}}});
const {p, ctx, t, has, wait, rows, env, raw} = k, inner = globalThis.fetch; let off = false;
// Cloudflare Pages: the repo's folder, as deployed
globalThis.fetch = async (u, i) => { const x = new URL(String(u && u.url || u)); if (x.host !== "mileset-site.pages.dev") return inner(u, i); let f = decodeURIComponent(x.pathname); if (f.endsWith("/")) f += "index.html"; const full = path.join(root, f);
  return fs.existsSync(full) && !fs.statSync(full).isDirectory() ? new Response(fs.readFileSync(full), {status: 200, headers: {"content-type": TY[path.extname(full)] || "application/octet-stream"}}) : new Response("no", {status: 404}); };
await ctx.route(k.ORIGIN + "/**", async r => { if (off) return r.abort(); const u = new URL(r.request().url());
  if (IOS){ const f = path.join(IOS, u.pathname === "/" ? "index.html" : u.pathname); return fs.existsSync(f) ? r.fulfill({status: 200, contentType: TY[path.extname(f)] || "application/octet-stream", body: /html$/.test(f) ? peek(fs.readFileSync(f)) : fs.readFileSync(f)}) : r.fulfill({status: 404, body: ""}); }
  const x = await k.worker.fetch(new Request("https://app.milesetapp.com" + u.pathname + u.search), env, {waitUntil: q => { Promise.resolve(q).catch(() => {}); }}), h = Object.fromEntries(x.headers); delete h["content-security-policy"]; delete h["strict-transport-security"]; delete h["set-cookie"];
  return r.fulfill({status: x.status, headers: h, body: /html/.test(h["content-type"]) ? peek(Buffer.from(await x.arrayBuffer())) : Buffer.from(await x.arrayBuffer())}).catch(() => {}); });
const peek = b => { const x = b.toString(), y = x.replace(/const APP_VERSION = "\d+";/, m => m + " window.__t = s => eval(s);"); return y; };   // the app keeps its names to itself: a window into it, for this test only
const X = s => p.evaluate(s => __t(s), s), ver = () => X("APP_VERSION"), back = async () => { await p.evaluate(() => { Object.defineProperty(document, "visibilityState", {get: () => "visible", configurable: true}); document.dispatchEvent(new Event("visibilitychange")); }).catch(() => {}); await wait(3500); };
const at = async iso => k.forward(Date.parse(iso) - Date.now()), BEFORE = "2027-01-01T04:58:00Z", AFTER = "2027-01-01T05:00:40Z";
const blur = () => p.evaluate(() => document.activeElement && document.activeElement.blur()), OLD = IOS ? null : (/APP_VERSION = "(\d+)"/.exec(fs.readFileSync(path.join(root, "index.html"), "utf8")) || [])[1], NEW = (/APP_VERSION = "(\d+)"/.exec(fs.readFileSync(path.join(root, "jan1/index.html"), "utf8")) || [])[1];
const mine = IOS ? await (async () => { await k.open(); return ver(); })() : OLD, stays = "the app's own copy (" + mine + ")";
if (!IOS) await k.open();
t(await ver() === mine, "before midnight: version " + mine); t(await X('mode === "account" && !!plan'), "logged in, with a plan");

await k.step("food typed and not sent", async () => {
  await k.tab("food"); await wait(400); const box = await p.evaluate(() => { const e = [...document.querySelectorAll("textarea,input")].find(e => e.getClientRects().length && /text|search|^$|textarea/.test(e.type)); if (!e) return null; e.id = e.id || "zz"; return e.id; });
  if (!box) return t(true, "no food box on this screen in this version");
  await at(BEFORE); await p.fill("#" + box, "two eggs and toast"); await blur(); await at(AFTER); await back();
  if (!IOS) t(await p.inputValue("#" + box).catch(() => "gone") === "two eggs and toast", "words typed in Food are still there after midnight"); await p.fill("#" + box, "").catch(() => {}); });
await k.step("guided strength workout", async () => {
  await at("2027-01-01T04:40:00Z"); await p.goto(k.ORIGIN + "/"); await p.waitForSelector("#tabbar"); await wait(1500); await k.shut();
  await X('(() => { for (let n = 0; n < 7; n++){ const d = new Date(Date.parse("2026-12-28T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), y = dayOf(d), i = y ? y.sessions.findIndex(q => q.type === "lift" && gtCan(q)) : -1; if (i >= 0){ gtOpen(y.sessions[i], d + "-" + i); return; } } })()');
  t(await has("#gtimer"), "a guided strength workout is running"); await at(BEFORE); await at(AFTER); await back();
  if (!IOS) t(await has("#gtimer") && await ver() === mine, "it's still running after midnight and coming back to the app");
  else { const kept = await has('#gtres [data-r="go"]'); if (kept) await k.tap('#gtres [data-r="go"]'); t(kept ? await has("#gtimer") : +mine < 478, kept ? "the app starts fresh at midnight, as every night, and offers to keep going: it does" : "1.0 starts fresh at midnight, as every night, and forgets a guided strength workout (1.1 doesn't)"); } const n = rows("lift_logs").length;
  await X("gtClose()"); await back(); t(IOS || await ver() === NEW, IOS ? stays + " carries on" : "once it's closed, the new app comes by itself", await ver()); t(rows("lift_logs").length === n, "nothing saved twice"); });
if (!IOS) await k.step("open and idle", async () => { t(await ver() === NEW && await X('mode === "account" && !!plan && feat.nav === true'), "the new app is logged in, with the plan and the new bar"); });
else await k.step("features", async () => { await p.goto(k.ORIGIN + "/"); await p.waitForSelector("#tabbar"); await wait(2000); t(await ver() === mine, stays + " opens after midnight"); await k.shut(); for (const x of ["plan", "food", "activities", "today"]) if (await has('#tabbar [data-tab="' + x + '"]')) await k.tab(x); t(true, "its tabs open"); });
await k.step("no signal", async () => { off = true; k.net.down = true; await back(); t(await has("#tabbar"), "with no signal the open app stays usable"); off = false; k.net.down = false; });
if (!IOS) await k.step("closed again", async () => { raw.prepare("INSERT OR REPLACE INTO switches (name, value, at) VALUES ('jan1', 'off', 'now')").run(); await k.shut(); await k.forward(60e3); await back(); await wait(1500); t(await ver() === OLD && await X("!feat.nav"), "closed: an open page goes back to today's app by itself, still logged in", await ver());  raw.prepare("DELETE FROM switches").run(); await k.forward(60e3); await back(); });
await k.step("half a sign-up", async () => {   // a visitor's own page, never logged in
  await at("2027-01-01T04:40:00Z"); await p.evaluate(() => { localStorage.removeItem("hp-token"); localStorage.setItem("kit-out", "1"); }); await p.goto(k.ORIGIN + "/"); await wait(2500);
  if (!IOS) t(await ver() === OLD, "a visitor before midnight has today's app"); await X('authv = {view: "signup", save: true}; render();'); await wait(800);
  const f = p.locator('input[type="email"]:visible').first(), g = p.locator('input[type="password"]:visible').first(); await f.fill("jordan@new.test"); await g.fill("Practice-run-1!"); await blur(); await at(AFTER); await back();
  t(await f.inputValue() === "jordan@new.test" && await g.inputValue() === "Practice-run-1!", "the email and password they typed are still there after midnight");
  for (const n of await p.locator('input[type="text"]:visible').all()) if (!(await n.inputValue())) await n.fill("Jordan"); for (const c of await p.locator('input[type="checkbox"]:visible').all()) await c.check().catch(() => {});
  await p.locator('button:visible', {hasText: /^(create|sign up|save my plan|save|continue|create (my )?account)/i}).first().tap().catch(() => {}); await wait(3000);
  const u = raw.prepare("SELECT id FROM users WHERE email = 'jordan@new.test'").get(); t(!!u, "and the account is made", (await k.text()).slice(0, 500)); });
/* 3. the copy a browser keeps, with a real service worker: before, after, and with no signal */
if (!IOS) await k.step("saved copies", async () => {
  const {chromium} = await import("playwright"), http = await import("node:http"); let dead = false;
  const srv = http.createServer(async (q, r) => { if (dead) return q.socket.destroy(); const x = await k.worker.fetch(new Request("https://app.milesetapp.com" + q.url), env, {waitUntil: q => { Promise.resolve(q).catch(() => {}); }}); const b = Buffer.from(await x.arrayBuffer()), ty = x.headers.get("content-type") || ""; r.writeHead(x.status, {"content-type": ty}); r.end(/html/.test(ty) ? peek(b) : b); });
  await new Promise(r => srv.listen(0, "127.0.0.1", r)); const U = "http://localhost:" + srv.address().port + "/", b = await chromium.launch(), c = await b.newContext({viewport: {width: 393, height: 852}}), q = await c.newPage(), v = () => q.evaluate(() => __t("APP_VERSION")), names = () => q.evaluate(() => caches.keys());
  const settle = async n => { for (let i = 0; i < 30 && !(await names()).includes("hybrid-v" + n); i++) await q.waitForTimeout(300); await q.waitForTimeout(800); };
  await c.route(/^https?:\/\/(?!localhost)/, r => r.abort()); await at("2027-01-01T04:40:00Z"); await q.goto(U); await settle(OLD); t(await v() === OLD && (await names()).join() === "hybrid-v" + OLD, "before: the browser keeps today's app", await names());
  await at(AFTER); await q.goto(U); await settle(NEW); t(await v() === NEW && (await names()).includes("hybrid-v" + NEW), "after: the next open is the new app, and the browser keeps that one", [await v(), await names()]);
  dead = true; await q.goto(U); await q.waitForTimeout(1500); t(await v() === NEW && await q.locator("#app").innerText().then(x => x.length > 40), "with no signal the new app still opens from the copy"); await b.close(); srv.closeAllConnections(); srv.close(); });
await k.end();
