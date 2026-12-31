// "Where did you hear about Mileset?" at sign-up (Nov 29, 2026; Matthew: "Do both"). Every new member is asked, tagged
// or not; optional since later Nov 29 (Matthew: "yes" to letting new members skip it): a skip saves as "skip" and Today
// doesn't ask again; the ?src= tag and the answer are both kept; "Other" keeps a short typed note; an old app that sends no
// answer can still sign up (and gets the optional Today card instead); the funnel counts an untagged answer as said-<answer>.
// Part 1: the real sign-up form in a browser, API mocked. Part 2: the real Worker code on a throwaway in-memory database
// (node:sqlite standing in for D1, every migration applied; never live data). No install needed beyond Playwright.
//   node tests/signup_source.mjs            (CHROME=/path/to/chrome if Playwright's browser isn't installed)
//   NO_BROWSER=1 node tests/signup_source.mjs
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import {DatabaseSync} from "node:sqlite";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let bad = 0; const t = (ok, name) => { console.log((ok ? "ok   " : "FAIL ") + name); if (!ok) bad++; };

// ---------- part 2: the Worker on an in-memory database ----------
function d1(db){
  const stmt = (q, args = []) => ({_q: q,
    bind: (...a) => stmt(q, a),
    first: async col => { const r = db.prepare(q).get(...args); return r === undefined ? null : col ? r[col] : {...r}; },
    all: async () => ({results: db.prepare(q).all(...args).map(r => ({...r}))}),
    run: async () => { const r = db.prepare(q).run(...args); return {success: true, meta: {changes: r.changes}}; },
    raw: async () => db.prepare(q).all(...args).map(r => Object.values(r))
  });
  return {prepare: q => stmt(q), batch: async list => Promise.all(list.map(s => /^\s*(SELECT|WITH)/i.test(s._q) ? s.all() : s.run().then(m => ({results: [], ...m})))),
    exec: async q => db.exec(q)};
}
// Copy the API next to its modules with the web-push library stubbed (it only builds push payloads, not used here).
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sigsrc-"));
fs.mkdirSync(path.join(tmp, "api"));
for (const f of fs.readdirSync(path.join(root, "api")).filter(f => /\.(m?js)$/.test(f)))
  fs.writeFileSync(path.join(tmp, "api", f), fs.readFileSync(path.join(root, "api", f), "utf8").replace(/from "@block65\/webcrypto-web-push"/, 'from "./_push_stub.mjs"'));
fs.writeFileSync(path.join(tmp, "api", "_push_stub.mjs"), "export async function buildPushPayload(){ throw new Error('push not in tests'); }\n");
fs.copyFileSync(path.join(root, "plan.js"), path.join(tmp, "plan.js"));
fs.copyFileSync(path.join(root, "units.js"), path.join(tmp, "units.js"));   // the Worker imports ../units.js too (Dec 7)
if (fs.existsSync(path.join(root, "api", "next"))) fs.cpSync(path.join(root, "api", "next"), path.join(tmp, "api", "next"), {recursive: true});   // the server's own plan.js and units.js, when it has them (Dec 31)
fs.mkdirSync(path.join(tmp, "hq")); fs.copyFileSync(path.join(root, "hq", "srcname.js"), path.join(tmp, "hq", "srcname.js"));   // and ../hq/srcname.js (Dec 22)
const worker = (await import(path.join(tmp, "api", "worker.js"))).default;
const db = new DatabaseSync(":memory:");
for (const m of fs.readdirSync(path.join(root, "api", "migrations")).filter(f => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(root, "api", "migrations", m), "utf8"));
const env = {DB: d1(db)}, ctx = {waitUntil(){}};
const call = async (method, p, token, data) => {
  const r = await worker.fetch(new Request("https://hybrid-api.test" + p, {method, headers: {"content-type": "application/json", Origin: "http://localhost:8000", ...(token ? {Authorization: "Bearer " + token} : {})}, body: data ? JSON.stringify(data) : undefined}), env, ctx);
  return {status: r.status, j: await r.json().catch(() => ({}))};
};
const row = email => db.prepare("SELECT src, src_answer, src_note FROM users WHERE email = ?").get(email.toLowerCase()) || {};
const signup = async (email, extra = {}) => call("POST", "/api/signup", null, {email, password: "Password123-1!", name: "Test", agree: true, ...extra});
const id = Date.now().toString(36);

await signup(`owner-${id}@sigsrc.test`, {heard: "matthew"});   // oldest account = owner
let r = await signup(`tagged-${id}@sigsrc.test`, {src: "ig_bio", heard: "friend"});
t(r.status === 200, "sign-up with a tag and an answer works");
let u = row(`tagged-${id}@sigsrc.test`); t(u.src === "ig_bio" && u.src_answer === "friend" && u.src_note === null, "tagged member: the tag and the answer are both kept");
r = await signup(`plain-${id}@sigsrc.test`, {heard: "tiktok"});
u = row(`plain-${id}@sigsrc.test`); t(u.src === "direct" && u.src_answer === "tiktok", "untagged member: src stays direct, the answer is kept");
r = await signup(`other-${id}@sigsrc.test`, {heard: "other", heard_note: "  Saw a <b>flyer</b>\nat\tthe track, honestly a long note that keeps going past sixty chars  "});
u = row(`other-${id}@sigsrc.test`); t(u.src_answer === "other" && u.src_note && u.src_note.length <= 60 && !/[<>\n\t]/.test(u.src_note) && /^Saw a/.test(u.src_note), "Other keeps a short, cleaned note (" + JSON.stringify(u.src_note) + ")");
r = await signup(`note-${id}@sigsrc.test`, {heard: "gym", heard_note: "should not be kept"});
t(row(`note-${id}@sigsrc.test`).src_note === null, "a note is only kept with Other");
r = await signup(`old-${id}@sigsrc.test`);
u = row(`old-${id}@sigsrc.test`); t(r.status === 200 && u.src_answer === null, "an older app with no answer can still sign up (answer left empty)");
const oldTok = r.j.token;
t((await call("GET", "/api/me", oldTok)).j.features.source === true, "...and gets the optional question on Today");
r = await signup(`bogus-${id}@sigsrc.test`, {heard: "nonsense"});
t(r.status === 200 && row(`bogus-${id}@sigsrc.test`).src_answer === null, "an unknown answer is ignored, never blocks the sign-up");
r = await signup(`skip-${id}@sigsrc.test`, {heard: "skip"});
t(r.status === 200 && row(`skip-${id}@sigsrc.test`).src_answer === "skip" && row(`skip-${id}@sigsrc.test`).src_note === null, "skipping at sign-up saves as skip, no channel");
t((await call("GET", "/api/me", r.j.token)).j.features.source === false, "...and a member who skipped isn't asked again on Today");
const newTok = (await call("POST", "/api/login", null, {email: `plain-${id}@sigsrc.test`, password: "Password123-1!"})).j.token;
t((await call("GET", "/api/me", newTok)).j.features.source === false, "a member who answered at sign-up is not asked again on Today");
t((await call("POST", "/api/account/source", oldTok, {answer: "other", note: "podcast"})).status === 200, "Today card answer saves");
u = row(`old-${id}@sigsrc.test`); t(u.src_answer === "other" && u.src_note === "podcast", "Today card Other keeps its note");
t((await call("POST", "/api/account/source", oldTok, {answer: "instagram"})).status === 200 && row(`old-${id}@sigsrc.test`).src_answer === "other", "answered once: a second answer doesn't overwrite");
t((await call("POST", "/api/account/source", oldTok, {answer: "nonsense"})).status === 400, "Today card accepts only the listed answers");
// funnel by source: run the nightly's count the way the cron does, then read funnel_daily.by_source
{ const wait = []; await worker.scheduled({cron: "*/15 * * * *", scheduledTime: Date.now()}, {...env, OUTBOX_URL: "http://127.0.0.1:1/none", NEWS_URL: "http://127.0.0.1:1/none", WEEKLY_AUTO: "0"}, {waitUntil: p => wait.push(p)});
  await Promise.allSettled(wait); }
const fd = db.prepare("SELECT by_source FROM funnel_daily ORDER BY day DESC LIMIT 1").get();
if (!fd || !fd.by_source) console.log("(no funnel_daily row from this cron string: by_source counts checked by tests/src_persist.mjs)");
else {
  const bs = JSON.parse(fd.by_source);
  t(bs["ig_bio"] && bs["ig_bio"].signed_up >= 1, "funnel: tagged member counted under the tag");
  t(bs["said-tiktok"] && bs["said-tiktok"].signed_up >= 1, "funnel: untagged member counted under said-<answer>");
  t(!bs["said-skip"], "funnel: a skip is never counted as a channel");
}

// ---------- part 1: the sign-up form ----------
if (!process.env.NO_BROWSER){
  const {chromium} = await import("playwright");
  const types = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json"};
  const srv = http.createServer((q, res) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
    fs.readFile(path.join(root, p), (e, b) => { if (e){ res.writeHead(404); res.end(); return; } res.writeHead(200, {"content-type": types[path.extname(p)] || "application/octet-stream"}); res.end(b); }); }).listen(8099);
  const b = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  const page = async query => {
    const p = await (await b.newContext()).newPage(); const sent = [];
    await p.route(/fonts\.googleapis|fonts\.gstatic|tile\.openstreetmap|open-meteo/, x => x.abort());
    await p.route(/hybrid-api\.hybridapp\.workers\.dev|\/api\//, x => { const url = x.request().url();
      if (/\/api\/signup/.test(url)){ sent.push(x.request().postDataJSON()); return x.fulfill({status: 400, json: {error: "test stop"}}); }
      return x.fulfill({json: {left: 80}}); });
    await p.goto("http://localhost:8099/index.html" + (query || "")); await p.waitForTimeout(700);
    await p.click('.welcome [data-act="authlogin"]'); await p.click('#authform [data-act="authsignup"]');   // Dec 8: the welcome has Continue + Log in; a no-plan sign-up starts from Log in
    await p.fill("#a-name", "Src Test"); await p.fill("#a-email", "q" + Date.now() + "@t.test"); await p.fill("#a-pass", "Testpass123-1!"); await p.check("#a-agree");
    return {p, sent};
  };
  const submit = async p => { await p.click('#authform button[type="submit"]'); await p.waitForTimeout(400); };
  let {p, sent} = await page("?src=ig_bio");
  t(await p.isVisible("#a-heard"), "the sign-up form shows the question");
  t((await p.$$eval("#a-heard [data-act=heardpick]", x => x.map(e => e.textContent))).join("|") === "An Instagram or Facebook ad|Instagram post or Reel|TikTok|A friend|Mileset's founder|Google search|A coach or gym|A run club|A creator or ambassador|Other", "it lists the 10 answers");
  t(!(await p.isVisible("#a-heard-note")), "the Other box is hidden until Other is picked");
  t(/optional/i.test(await p.textContent("#a-heard-l")), "the question says it's optional");
  await submit(p);
  t(sent.length === 1 && sent[0].heard === "skip" && sent[0].src === "ig_bio" && !(await p.textContent("#authform .err")).includes("Pick where"), "it's optional: no pick still signs up, sent as skip with the tag kept");
  t(await p.inputValue("#a-email") !== "" && await p.isChecked("#a-agree") && await p.inputValue("#a-pass") === "Testpass123-1!", "typed fields, the password too, survive a server error");
  await p.click('[data-act=heardpick][data-v=tiktok]'); await p.click('[data-act=heardpick][data-v=tiktok]');
  t(await p.getAttribute('[data-act=heardpick][data-v=tiktok]', "aria-pressed") === "false", "tapping the picked answer again clears it");
  await submit(p);
  t(sent.length === 2 && sent[1].heard === "skip", "...and a cleared pick sends skip");
  sent.length = 0;
  await p.click('[data-act=heardpick][data-v=instagram]');
  t(await p.getAttribute('[data-act=heardpick][data-v=instagram]', "aria-pressed") === "true" && await p.inputValue("#a-name") === "Src Test", "picking marks it without clearing what was typed");
  await submit(p);
  t(sent.length === 1 && sent[0].heard === "instagram" && sent[0].src === "ig_bio" && sent[0].heard_note === undefined, "the sign-up sends the answer and keeps the ?src= tag");
  t(await p.getAttribute('[data-act=heardpick][data-v=instagram]', "aria-pressed") === "true", "the pick stays marked after the form re-renders");
  t(await p.inputValue("#a-pass") === "Testpass123-1!", "a server error keeps the password too, so Create account works again without retyping");
  await p.close();
  ({p, sent} = await page(""));
  await p.click('[data-act=heardpick][data-v=other]');
  t(await p.isVisible("#a-heard-note"), "picking Other shows a short box");
  await p.fill("#a-heard-note", "A flyer at the track"); await submit(p);
  t(sent.length === 1 && sent[0].heard === "other" && sent[0].heard_note === "A flyer at the track", "Other sends its note");
  await p.click('[data-act=heardpick][data-v=club]');
  t(!(await p.isVisible("#a-heard-note")), "switching away from Other hides the box");
  await submit(p);
  t(sent[1] && sent[1].heard === "club" && sent[1].heard_note === undefined, "and drops the note");
  await p.setViewportSize({width: 375, height: 812});
  await p.screenshot({path: path.join(os.tmpdir(), "signup-source.png"), fullPage: true});
  await p.click('[data-act=authlogin]');
  t(!(await p.$("#a-heard")), "the log-in form doesn't ask");
  await b.close(); srv.close();
}
fs.rmSync(tmp, {recursive: true, force: true});
console.log(bad ? bad + " failed" : "all passed");
process.exit(bad ? 1 : 0);
