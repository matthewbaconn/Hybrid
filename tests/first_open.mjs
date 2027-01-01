// The first open of the iPhone app on a phone (Jan 1, 2027, Boss: "i just want to know when someone downloads an app"): the real API on a throwaway
// database, with made-up phones that keep cookies the way an iPhone does. Checks: one count and one notification per phone, however often it opens;
// the website never counts; a sign-up or log-in lands on the day that phone first opened; a member's phone never counts after logging out; an
// email sign-up in the app is noted as iphone; the note can't tell two phones apart and the table holds numbers only.   cd api && node ../tests/first_open.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs"; import {tmpdir} from "node:os"; import {join} from "node:path";
import {d1exec} from "./d1_local.mjs";
import {firstOpen, firstOpenText, appleDay, PUSHES} from "../api/first_open.mjs";
import {fromApp} from "../api/hq_launch.mjs";
let bad = 0; const ok = (c, m, d) => { console.log((c ? "ok   " : "FAIL ") + m + (c || d === undefined ? "" : "  " + JSON.stringify(d))); if (!c) bad++; };
const UA = "App/16 CFNetwork/3896.300.71 Darwin/27.3.0", sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- the pure parts ----------
{ const R = h => ({headers: new Headers(h)});
  ok(fromApp(R({"User-Agent": UA}), {}) && !fromApp(R({"User-Agent": "Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148", Origin: "https://app.milesetapp.com"}), {}) && !fromApp(R({"User-Agent": "Vesper/2 CFNetwork/1 Darwin/1"}), {}) && !fromApp(R({"User-Agent": UA, Origin: "https://x.test"}), {}), "the app's own requests are known by how iOS sends them; Safari, other apps and websites aren't");
  ok(appleDay(Date.parse("2027-01-02T07:59:00Z")) === "2027-01-01" && appleDay(Date.parse("2027-01-02T08:00:00Z")) === "2027-01-02", "a day is Apple's day, so it lines up with Apple's download count");
  const t = firstOpenText(12, 3, Date.parse("2027-01-02T19:14:00Z")); ok(t.title.length <= 34 && t.body === "2:14 PM · first open. Today: 12 new, 3 signed up." && t.body.length <= 90, "the notification reads plainly", t);
  let n = PUSHES - 1, told = 0; const env = {DB: {prepare: () => ({bind: () => ({first: async () => ({opens: ++n, signups: 0})})})}}, q = () => firstOpen({method: "POST", headers: new Headers({"User-Agent": UA})}, env, "/api/guest-step", {ok: true, counted: true}, () => told++);
  await q(); await q(); ok(told === 1 && n === PUSHES + 1, "past " + PUSHES + " a day it still counts but stops buzzing");
  ok(await firstOpen({method: "POST", headers: new Headers({"User-Agent": UA})}, {DB: {prepare(){ throw new Error("no such table"); }}}, "/api/guest-step", {ok: true, counted: true}, () => told++) === null && told === 1, "a database that can't answer never breaks the app's request"); }

// ---------- the real API ----------
const PORT = 8817, API = "http://127.0.0.1:" + PORT, dir = mkdtempSync(join(tmpdir(), "fo-"));
const api = new URL("../api/", import.meta.url).pathname, sql = q => { const o = JSON.parse(d1exec(dir, q)); return (o[o.length - 1] || {}).results || []; };
execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {cwd: api, stdio: "ignore", env: {...process.env, CI: "1"}});
const dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--local-upstream", "127.0.0.1:" + PORT, "--persist-to", dir, "--var", "OUTBOX_URL:http://127.0.0.1:1/none"], {cwd: api, stdio: process.env.FO_DEBUG ? "inherit" : "ignore", detached: true});
const phone = h => { let note = ""; return {get note(){ return note; }, async post(p, b, o = {}){
  const r = await fetch(API + p, {method: o.m || "POST", headers: {"Content-Type": "application/json", ...(h || {"User-Agent": UA}), ...(note ? {Cookie: note} : {}), ...(o.token ? {Authorization: "Bearer " + o.token} : {})}, body: JSON.stringify(b)});
  const c = r.headers.get("set-cookie"); if (c) note = c.split(";")[0]; return {s: r.status, j: await r.json(), c}; }}; };
const door = p => p.post("/api/guest-step", {step: "door", src: ""}), PW = "First-open-123!", join_ = (p, email) => p.post("/api/signup", {email, password: PW, name: "Ann", agree: true});
const row = () => { const r = sql("SELECT * FROM iphone_first_opens"); return r.map(x => [x.opens, x.signups, x.logins].join()).join("|"); };
try {
  for (let i = 0; i < 60; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1000); }
  const web = phone({"User-Agent": "Mozilla/5.0 (iPhone)", Origin: "https://app.milesetapp.com"}); await door(web); ok(!web.note && row() === "", "the website's start page isn't an iPhone open and gets no note");
  const owner = phone({Origin: "http://localhost:8000"}); await join_(owner, "owner@fo.test");
  const a = phone(), b = phone(), c = phone();
  const first = await door(a); ok(first.s === 200 && row() === "1,0,0", "a phone's first open counts one", row());
  ok(/HttpOnly/.test(first.c) && /Secure/.test(first.c) && /Max-Age=34560000/.test(first.c), "the note stays on the phone, out of the page's reach", first.c);
  await door(a); await door(a); await a.post("/api/guest-step", {step: "form", src: ""}); ok(row() === "1,0,0", "opening it again never counts again", row());
  await door(b); await door(c); ok(row() === "3,0,0" && a.note === b.note && b.note === "ms_app=" + appleDay(Date.now()), "every phone gets the very same note that day, so it can't tell two apart", [a.note, b.note]);
  const no = await a.post("/api/signup", {email: "ann@fo.test", password: "short", name: "Ann", agree: true}); ok(no.s === 400 && row() === "3,0,0" && a.note !== "ms_app=done", "a refused sign-up isn't a sign-up");
  const up = await join_(a, "ann@fo.test"); ok(up.s === 200 && row() === "3,1,0" && a.note === "ms_app=done", "a sign-up is counted on that phone's first day", [row(), a.note]);
  await door(a); ok(row() === "3,1,0", "logged out later: still not a first open");
  await b.post("/api/login", {email: "ann@fo.test", password: PW}); ok(row() === "3,1,1" && b.note === "ms_app=done", "a phone whose owner already has an account counts as a log-in", row());
  const old = phone(); await old.post("/api/settings", {units_pref: "metric"}, {m: "PUT", token: up.j.token}); await door(old); ok(old.note === "ms_app=done" && row() === "3,1,1", "a member's phone from before this existed is never a first open", [old.note, row()]);
  await sleep(1500); const ev = sql("SELECT kind, detail, COUNT(*) AS n FROM events WHERE kind IN ('first_open_notice','signup_from') GROUP BY kind, detail ORDER BY kind, detail");
  ok(ev.filter(e => e.kind === "first_open_notice").reduce((t, e) => t + e.n, 0) === 3, "one notification per phone", ev);
  ok(ev.some(e => e.detail === "iphone" && e.n === 1) && ev.some(e => e.detail === "web" && e.n === 1), "an email sign-up in the iPhone app is noted as iphone, one on the website as web", ev);
  ok(sql("PRAGMA table_info(iphone_first_opens)").map(x => x.name).join() === "day,opens,signups,logins", "the table holds a day and three numbers, nothing else");
} finally { try { process.kill(-dev.pid, "SIGKILL"); } catch(e){} rmSync(dir, {recursive: true, force: true}); }
console.log(bad ? bad + " first open check(s) failed" : "first open: all checks pass"); process.exit(bad ? 1 : 0);
