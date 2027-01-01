// The January 1 switch (api/jan1.mjs) on the real Worker with a throwaway database: not one address or answer changes a second before midnight New York time,
// everything together after, and one row closes it again. Nothing outside is reached.   node tests/jan1.mjs
import fs from "node:fs"; import { spawnSync } from "node:child_process"; import path from "node:path"; import {fileURLToPath} from "node:url"; import {DatabaseSync} from "node:sqlite";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), rd = f => fs.readFileSync(path.join(root, f), "utf8"); let bad = 0; const t = (c, n, x) => { console.log((c ? "ok   " : "FAIL ") + n + (c || x === undefined ? "" : " " + JSON.stringify(x))); if (!c) bad++; };
const Real = Date.now, M = Date.UTC(2027, 0, 1, 5); let clock = M - 3600e3; Date.now = () => clock;
let asked = []; globalThis.fetch = async u => { asked.push(String(u && u.url || u)); return new Response("<html><head></head><body>x</body></html>", {status: 200, headers: {"content-type": "text/html"}}); };
const {default: worker} = await import("../api/worker.js"), {BUILD13: ALL13} = await import("../api/build13.mjs"), {JAN1, JAN1_FILES, jan1Path, jan1On, jan1Read, jan1Reset} = await import("../api/jan1.mjs"), {LOGO_START, logoPath} = await import("../api/logo_switch.mjs");
// Version 1.2's four (Jan 1, 2027): only Apple's review account and Matthew's own have them until 1.2 is released
const HELD12 = ["easyplan", "fasting", "weekrow", "applebar"], BUILD13 = ALL13.filter(k => !HELD12.includes(k));

/* the folder and the settings */
const toml = rd("api/wrangler.toml"), V = k => (new RegExp("^" + k + ' = "([^"]*)"', "m").exec(toml) || [])[1], names = V("JAN1_OPEN").split(",");
t(JAN1 === M && JAN1 === LOGO_START, "midnight New York time, the same moment as the logo");
t(BUILD13.every(k => names.includes(k)) && names.length === BUILD13.length && !names.includes("all") && V("BUILD13_OPEN") === "" && V("CONNECT_FROM") === "2027-01-01", "every feature by name, and none open before");
const walk = d => fs.readdirSync(path.join(root, d), {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(d + "/" + e.name) : [d + "/" + e.name]);
t(JSON.stringify(walk("jan1").map(f => f.slice(4)).sort()) === JSON.stringify([...JAN1_FILES].sort()), "the list is exactly the /jan1/ folder", walk("jan1"));
const app = rd("jan1/index.html"), sw = rd("jan1/sw.js"), ver = (/APP_VERSION = "(\d+)"/.exec(app) || [])[1];
t(+ver >= 479 && sw.includes("hybrid-v" + ver) && +ver > +(/APP_VERSION = "(\d+)"/.exec(rd("index.html")) || [])[1], "the new app is version " + ver + ", newer than today's");
const list = JSON.parse(/const FILES = (\[[^\]]*\])/.exec(sw)[1]).map(f => f.replace(/^\.\//, "/").replace(/^\/$/, "/index.html")), there = f => fs.existsSync(path.join(root, JAN1_FILES.has(f) ? "jan1" + f : f.slice(1)));
t(list.length > 8 && list.every(there), "every file the new app keeps for offline exists", list.filter(f => !there(f)));
const uses = [...new Set([...app.matchAll(/(?:src|href)=["'](?:\.\/)?((?:vendor|brand|splash|home)\/[\w./-]+|[\w-]+\.(?:js|css|png|svg|ico|webmanifest))/g)].map(m => "/" + m[1]))]; t(uses.length > 10 && uses.every(there), "so does every script, picture and icon its page names (" + uses.length + ")", uses.filter(f => !there(f)));
// Jan 1, 2027: the server's copy is version 1.2's, a little newer than the app's in /jan1/, so iPhone 1.2 can be tried before it is released. A plan saved by today's app comes out the same in both.
t(rd("api/next/units.js") === rd("jan1/units.js"), "the server and the new app share the same units");
{ const r = spawnSync(process.execPath, ["tests/plan_saved_same.mjs"], {cwd: root, encoding: "utf8", env: {...process.env, OLD: path.join(root, "jan1/plan.js"), NEW: path.join(root, "api/next/plan.js")}});
  t(r.status === 0, "the server builds every saved plan the same as the new app", String(r.stdout).slice(-600)); }
t(/SIZE_FROM = "2027-01-04"/.test(rd("jan1/plan.js")), "smaller food targets on short days start January 4 in both");

/* the real Worker */
const raw = new DatabaseSync(":memory:"); for (const f of fs.readdirSync(path.join(root, "api/migrations")).filter(x => x.endsWith(".sql")).sort()) raw.exec(rd("api/migrations/" + f));
let down = false, reads = 0;
const st = (sql, p = []) => ({bind: (...a) => st(sql, a), first: async c => { if (/FROM switches/.test(sql)){ reads++; if (down === "slow") return new Promise(() => {}); if (down) throw new Error("no database"); } const r = raw.prepare(sql).get(...p); return r ? c ? r[c] : r : null; }, all: async () => ({results: raw.prepare(sql).all(...p), success: true}), run: async () => { if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return {results: raw.prepare(sql).all(...p), success: true}; const r = raw.prepare(sql).run(...p); return {success: true, meta: {changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid)}}; }});
const env = {DB: {prepare: s => st(s), exec: async s => raw.exec(s), batch: async l => { const r = []; for (const s of l) r.push(await s.run()); return r; }}, OWNER_EMAIL: "owner@new.test", APP_URL: "https://app.milesetapp.com", MILESET_DOMAIN: V("MILESET_DOMAIN"), BUILD13_OPEN: V("BUILD13_OPEN"), CONNECT_FROM: V("CONNECT_FROM"), JAN1_OPEN: V("JAN1_OPEN")};
const ctx = {waitUntil: p => { Promise.resolve(p).catch(() => {}); }, passThroughOnException(){}};
const get = async u => { asked = []; const r = await worker.fetch(new Request(u), env, ctx); return {s: r.status, from: (asked.find(a => /pages\.dev/.test(a)) || "").replace("https://mileset-site.pages.dev", "")}; };
const APP = "https://app.milesetapp.com", SITE = "https://milesetapp.com", paths = ["/", "/index.html", "/?src=x", "/plan.js", "/units.js", "/share.js", "/share_looks.js", "/sw.js", "/vendor/share/look-name.woff2", "/vendor/leaflet.js", "/icon-192.png", "/manifest.webmanifest", "/brand/strava-connect.svg", "/hq/", "/hq/index.html", "/privacy"];
const base = (host, p) => { const [a, q] = p.split("?"); return logoPath((host === APP || /^\/(brand\/|privacy|icon-)/.test(a) ? "" : "/home") + a) + (q ? "?" + q : ""); };
for (const [when, label] of [[M - 3600e3, "an hour"], [M - 1, "a millisecond"]]){ clock = when; const w = []; for (const h of [APP, SITE, "https://app.hybrdrunning.com"]) for (const p of paths){ const g = await get(h + p); if (g.from && g.from !== base(h === SITE ? SITE : APP, p)) w.push([h + p, g.from]); } t(!w.length && !reads, label + " before: every address reads the same file as today, and the switch isn't even looked at", w); }
clock = M; { const got = {}; for (const p of paths) got[p] = (await get(APP + p)).from;
  t(got["/"] === "/jan1/" && got["/index.html"] === "/jan1/" && got["/?src=x"] === "/jan1/?src=x" && ["/plan.js", "/units.js", "/share.js", "/share_looks.js", "/sw.js", "/vendor/share/look-name.woff2"].every(p => got[p] === "/jan1" + p), "midnight: the app's address hands out the new app", got);
  t(got["/vendor/leaflet.js"] === "/vendor/leaflet.js" && got["/icon-192.png"] === "/newlogo/icon-192.png" && got["/manifest.webmanifest"] === "/newlogo/manifest.webmanifest" && got["/hq/"] === "/hq/", "its other files, the new icons and HQ stay where they are", got);
  t((await get("https://app.hybrdrunning.com/")).from === "/jan1/", "the old app address, still on some Home Screens, gets it too");
  const w = []; for (const p of paths){ const g = await get(SITE + p); if (/^\/jan1/.test(g.from)) w.push([p, g.from]); } t(!w.length, "the website never does", w); }
for (const at of [M - 1, M]){ clock = at; t((await get(APP + "/jan1/")).s === 404 && (await get(APP + "/jan1/index.html")).s === 404, "the folder itself can't be opened " + (at < M ? "before" : "after")); }

/* the features */
clock = M - 7200e3; const API = "https://hybrid-api.hybridapp.workers.dev";
const req = async (m, p, b, tok) => { const r = await worker.fetch(new Request(API + p, {method: m, headers: {"content-type": "application/json", origin: APP, "CF-Connecting-IP": "10.1.1.1", ...(tok ? {authorization: "Bearer " + tok} : {})}, body: b ? JSON.stringify(b) : undefined}), env, ctx); return {s: r.status, ...(await r.json().catch(() => ({})))}; };
const join = async n => (await req("POST", "/api/signup", {email: n + "@new.test", password: "Practice-run-1!", name: n, agree: true})).token; const own = await join("owner"), mem = await join("casey");
const on = async tok => { const f = (await req("GET", "/api/me", null, tok)).features || {}; return ALL13.filter(k => f[k]); };
clock = M - 1; t((await on(mem)).length === 0, "a millisecond before: a member has none of them");
const D = "2026-12-31"; t((await req("PUT", "/api/lifts", {date: D, sets: [{ex: "Back squat", weight: 185, hit: true, reps: 5, sets: 3}]}, mem)).s === 200, "a lift saved before midnight");
clock = M; t((await on(mem)).length === BUILD13.length, "midnight: the same member, same log-in, has all " + BUILD13.length, BUILD13.filter(k => !names.includes(k)));
{ const f = await on(own); t(HELD12.every(k => f.includes(k)), "version 1.2's four are on for Matthew's own account only", f); }
{ const n = await join("newbie"), f = await on(n); t(f.length === BUILD13.length, "someone who joins a moment later too", f); }
const f0 = await req("GET", "/api/founding"); t(f0.simple === true && f0.eatplan === true, "and the sample runner's page is told");

/* closing it, and a database that doesn't answer */
const set = v => raw.prepare("INSERT OR REPLACE INTO switches (name, value, at) VALUES ('jan1', ?, 'now')").run(v);
set("off"); clock += 31e3; t((await get(APP + "/")).from === "/" && (await get(APP + "/plan.js")).from === "/plan.js" && (await on(mem)).length === 0, "closed: within half a minute today's app is back and the features are off");
{ const me = await req("GET", "/api/me", null, mem); t(me.lifts && me.lifts.length === 1, "and what was saved is still there"); }
down = true; clock += 31e3; t((await get(APP + "/")).from === "/", "the database can't be read: it stays closed");
down = false; set("on"); clock += 31e3; t((await get(APP + "/")).from === "/jan1/" && (await on(mem)).length === BUILD13.length, "opened again");
down = true; clock += 31e3; t((await get(APP + "/")).from === "/jan1/", "the database can't be read: it stays open");
down = "slow"; clock += 31e3; { const t0 = performance.now(); const g = await get(APP + "/"); t(g.from === "/jan1/" && performance.now() - t0 < 3000, "a database that hangs holds a visitor up for 1.5 seconds at most, once"); }
down = false; reads = 0; clock += 31e3; for (let i = 0; i < 20; i++) await get(APP + "/"); t(reads === 1, "twenty visits read the switch once", reads);
jan1Reset(); t(!jan1On({JAN1_OPEN: ""}, M + 1) && jan1Path("/", {JAN1_OPEN: ""}, M + 1) === null && !jan1On(null, M + 1), "without the list nothing opens at midnight");
Date.now = Real; console.log(bad ? bad + " failed" : "January 1 switch: all checks pass"); process.exit(bad ? 1 : 0);
