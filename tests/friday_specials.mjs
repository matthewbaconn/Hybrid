// The Friday surprises (api/friday_specials.mjs, Dec 23, 2026): the Quitter's Day challenge, its results and "Your January". First the
// counting rules, then three Fridays on a local API with a throwaway database, a test key and a fake Resend: no live data, no real mail.
//   cd api && node ../tests/friday_specials.mjs
import {spawn, execFileSync} from "node:child_process";
import {mkdtempSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import http from "node:http";
import {d1exec} from "./d1_local.mjs";
import {specialFor, dayCount, resultsSubject, resultsOpening, monthMail} from "../api/friday_specials.mjs";
let failed = 0;
const ok = (cond, msg) => { console.log((cond ? "ok " : "::error::") + msg); if (!cond) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

ok(["2026-12-25", "2027-01-01", "2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29", "2027-02-19", "2027-02-26"].map(d => specialFor(d)).join() === ",,challenge,results,,month,,month", "each surprise is on its own Friday");
const run = {type: "run"}, lift = {type: "lift"};
ok(dayCount({acts: [run]}) === 1 && dayCount({taps: 1}) === 1 && dayCount({lift: true}) === 1, "a synced run, a Done tap or logged sets is one workout");
ok(dayCount({acts: [run], taps: 1, matched: 1}) === 1, "a run that synced and is checked off counts once");
ok(dayCount({acts: [run], taps: 1}) === 2 && dayCount({acts: [run], taps: 2, matched: 1}) === 2, "a run that synced and another session tapped Done count as two");
ok(dayCount({taps: 1, matched: 1}) === 1, "a tapped session that also matched a Strava workout still counts, once");
ok(dayCount({acts: [lift], lift: true}) === 1 && dayCount({taps: 1, lift: true}) === 1 && dayCount({acts: [run], lift: true}) === 2, "logged sets add one only when nothing else covers them");
ok(resultsSubject(4) === null && resultsSubject(5) === "5 of us skipped Quitter's Day", "under 5 finishers the count stays out of the subject");
const fin = {workouts: 3, food: 3};
ok(!/ of us/.test(resultsOpening({mine: fin, count: 2})) && resultsOpening({mine: null, count: 2, joined: "2026-12-01"}) === null, "and out of the words");
ok(resultsOpening({mine: null, count: 9, joined: "2027-01-10T00:00:00Z"}) === null, "someone who joined after it started isn't told they missed it");
ok(monthMail({name: "Sam", mine: {workouts: 0, food: 5}, date: "2027-01-29"}) === null, "no workouts, no month email");

const H = {"Content-Type": "application/json", Origin: "http://localhost:8000"};
const NEWS = `<script>\nconst NEWS = [\n  ["cal", "Move a workout to another day", "Open Plan and drag it.", "plan", null, "2027-01-13"],\n  ["fork", "Log food faster", "Tap the camera on Food.", "food", null, "2027-01-12"],\n];\n</script>`;
const profile = JSON.stringify({name: "T", goal: "half", start: "2026-12-07", raceDate: "2027-03-14", goalSec: 6240, weekly: 20, longest: 8, prDist: "10k", prSec: 2910, weight: 178, goalWeight: 172, lifts: 3, liftExp: "Some", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6});
const ASKED = JSON.stringify([{live: "2026-12-20", line: "Too old to show."}, {live: "2027-01-06", line: "You can try the first test thing."}, {live: "2027-01-13", line: "You can try the second test thing."}]);   // made up, tests only
async function friday(port, date, names, setup, body){
  const NOW = date + "T15:30:00.000Z", API = "http://127.0.0.1:" + port, M = "http://127.0.0.1:" + (port + 1), mails = [];
  let ai = 0;
  const mock = http.createServer((q, s) => { let b = ""; q.on("data", d => b += d); q.on("end", () => {
    if (q.url.startsWith("/news")){ s.writeHead(200, {"Content-Type": "text/html"}); return s.end(NEWS); }
    if (q.url.startsWith("/ai")) ai++;
    if (q.url.startsWith("/emails")) try { const j = JSON.parse(b); for (const m of Array.isArray(j) ? j : [j]) if (!(m.headers && m.headers["X-Mileset-Copy"])) mails.push(m); } catch(e){}
    s.writeHead(q.url.startsWith("/outbox") ? 404 : 200, {"Content-Type": "application/json"}); s.end('{"id":"x"}'); }); }).listen(port + 1, "127.0.0.1");
  const dir = mkdtempSync(join(tmpdir(), "fs-")), sql = q => JSON.parse(d1exec(dir, q))[0].results;
  execFileSync("npx", ["wrangler", "d1", "migrations", "apply", "hybrid", "--local", "--persist-to", dir], {stdio: "ignore", env: {...process.env, CI: "1"}});
  const dev = spawn("npx", ["wrangler", "dev", "--port", String(port), "--local-upstream", "127.0.0.1:" + port, "--persist-to", dir, "--test-scheduled", "--var", "MAIL_NOW:" + NOW, "--var", "WEEKLY_NOW:" + NOW, "--var", "OWNER_EMAIL:owner@fs.test",
    "--var", "YOU_ASKED_ADD:" + ASKED, "--var", "NEWS_URL:" + M + "/news", "--var", "OUTBOX_URL:" + M + "/outbox", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:" + M + "/emails", "--var", "ANTHROPIC_URL:" + M + "/ai", "--var", "ANTHROPIC_API_KEY:test"], {stdio: process.env.FS_DEBUG ? "inherit" : "ignore", detached: true});
  try {
    for (let i = 0; i < 40; i++){ try { if ((await fetch(API + "/api/health")).ok) break; } catch(e){} await sleep(1500); }
    for (const n of ["Owner", ...names]) await fetch(API + "/api/signup", {method: "POST", headers: H, body: JSON.stringify({email: n.toLowerCase() + "@fs.test", password: "Friday-mail-123!", name: n, agree: true})}).catch(() => {});
    await sleep(1500);
    const id = Object.fromEntries(sql("SELECT id, name FROM users").map(r => [r.name, r.id]));
    const act = (n, d, src, type, mi, min) => `INSERT INTO activities (id, user_id, source, ext_id, date, type, name, mi, minutes, created) VALUES ('${n + d + src + type}', '${id[n]}', '${src}', '${d + type}', '${d}', '${type}', 'W', ${mi}, ${min}, '${d}T12:00:00Z');`;
    const tap = (n, d, auto) => `INSERT INTO done (user_id, key) VALUES ('${id[n]}', '${d}-0');` + (auto ? `INSERT INTO done_auto (user_id, key, act_id, created, src) VALUES ('${id[n]}', '${d}-0', 'a', '${d}', '${auto}');` : "");
    const ate = (n, ...ds) => ds.map(d => `INSERT INTO food (id, user_id, date, meal, name, created) VALUES ('${n + d}', '${id[n]}', '${d}', 'Lunch', 'Rice', '${d}');`).join("");
    sql(`INSERT OR IGNORE INTO not_members (user_id, why, created) VALUES ('${id.Owner}', 'owner', '2026-12-01'); DELETE FROM lifecycle_mail; DELETE FROM mail_sent; UPDATE users SET created = '2026-12-05T12:00:00Z', last_seen = '${date}T01:00:00Z';` + setup({id, act, tap, ate}));
    mails.length = 0;
    const tick = async () => { for (let k = 0; k < 4; k++){ try { if ((await fetch(API + "/__scheduled?cron=*+*+*+*+*")).ok) break; } catch(e){} await sleep(1000); } await sleep(4000); };
    await tick();
    const test = mails.filter(m => /^\[Test\]/.test(m.subject)), draft = sql("SELECT * FROM weekly_drafts")[0];
    ok(test.length === 1 && test[0].to[0] === "owner@fs.test" && mails.length === 1 && test[0].text.includes("/api/weekly/" + draft.token), date + ": only Matthew gets the copy with the cancel link first");
    const page = await (await fetch(API + "/api/weekly/" + draft.token)).text();
    sql(`UPDATE weekly_drafts SET send_after = '${date}T15:29:00.000Z'`); mails.length = 0; await tick();
    const of = n => mails.filter(m => m.to[0] === n.toLowerCase() + "@fs.test"); await body({mails, of, draft, page, test: test[0], ai});
    ok(mails.every(m => /The Mileset Team/.test(m.text) && /Unsubscribe: http/.test(m.text) && m.headers["List-Unsubscribe"] && !/undefined|NaN|\bnull\b|\{name\}|[—–]/.test(m.subject + m.text)), date + ": every one is signed, has an unsubscribe link and no gaps in the words");
    const n = mails.length; await tick(); ok(mails.length === n, date + ": a second run sends nothing more");
  } finally { try { process.kill(-dev.pid); } catch(e){} mock.close(); rmSync(dir, {recursive: true, force: true}); }
}
try {
  await friday(8861, "2027-01-08", ["Sam", "Quiet", "Optout", "New"], ({id}) => `UPDATE users SET created = '2026-10-01T12:00:00Z', last_seen = '2026-10-20T12:00:00Z' WHERE id = '${id.Quiet}'; UPDATE users SET no_mail = 1 WHERE id = '${id.Optout}'; UPDATE users SET created = '2027-01-08T13:00:00Z' WHERE id = '${id.New}';`, ({of, page, ai}) => {
    const m = of("Sam")[0] || {};
    ok(m.subject === "Today is Quitter's Day. Let's skip it." && /^Hey Sam,/.test(m.text) && /through Thursday, January 14/.test(m.text) && /Do 3 workouts/.test(m.text) && /Log your food on 3 days/.test(m.text), "challenge: the agreed words");
    ok(/\n\nYou asked, we built it: You can try the first test thing\.\n\nThe Mileset Team/.test(m.text) && (m.html.match(/You asked, we built it:/g) || []).length === 1 && /first test thing/.test(page) && !/Too old/.test(m.text), "challenge: one line about what a member asked for that went live this week, and Matthew sees it on his page");
    ok(of("Quiet").length === 1, "challenge: someone who's been away over 60 days gets the surprise too");
    ok(!of("Optout").length && !of("New").length, "challenge: not to someone who unsubscribed or joined this morning");
    ok(/Quitter&#39;s Day|Quitter's Day/.test(page) && ai === 0, "challenge: Matthew's page shows the words, and no AI is used");
  });
  const wk = ["2027-01-08", "2027-01-10", "2027-01-14"], sent = "INSERT INTO mail_sent (id, sent_at, sent) VALUES ('2027-01-08-weekly', '2027-01-08T17:00:00Z', 80);", fins = ["A1", "A2", "A3", "A4", "Sam"];
  await friday(8864, "2027-01-15", [...fins, "Missed", "Strava", "Late"], ({id, act, tap, ate}) => sent + fins.map((n, i) => (i % 2 ? wk.map(d => act(n, d, "garmin", "run", 3, 30)).join("") : wk.map(d => tap(n, d)).join("")) + ate(n, ...wk)).join("") +
    wk.map(d => act("Strava", d, "strava", "run", 5, 50) + tap("Strava", d, "strava")).join("") + ate("Strava", ...wk) + `INSERT INTO member_stories (date, user_id, name, about, quote, stats, photo, said_yes) VALUES ('2027-01-15', '${id.A1}', 'Ana', 'Ana lifts twice a week.', 'It fits my week.', '14 workouts since December.', 'https://app.milesetapp.com/brand/x.jpg', '2027-01-12');` + act("Missed", "2027-01-07", "manual", "run", 3, 30) + `UPDATE users SET created = '2027-01-11T12:00:00Z' WHERE id = '${id.Late}';`, ({of, draft}) => {
    const s = of("Sam")[0] || {}, m = of("Missed")[0] || {}, l = of("Late")[0] || {};
    ok(s.subject === "5 of us skipped Quitter's Day" && JSON.parse(draft.special).count === 5, "results: the real count, Strava workouts not in it (" + s.subject + ")");
    ok(/Hey Sam, you did it\./.test(s.text) && /5 of us finished/.test(s.text) && /Here's your first say/.test(s.text), "results: a finisher is told so");
    ok(/Hey Missed, 5 of us finished last week's challenge/.test(m.text) && /Log food faster/.test(m.text) && /Move a workout/.test(m.text), "results: others get the count, then the week's features with food");
    ok([s, m, l].every(x => /You asked, we built it: You can try the second test thing\./.test(x.text) && !/first test thing/.test(x.text)), "results: this week's line, not last week's");
    ok(/Meet Ana\n/.test(l.text) && /\u201cIt fits my week\.\u201d/.test(l.text) && /brand\/x\.jpg/.test(l.html), "story: shown in the Friday email once the member said yes");
    ok(!/finished|you did it/.test(l.text || "x finished"), "results: someone who joined later gets the usual greeting");
  });
  await friday(8867, "2027-01-29", ["Sam", "Metric", "Idle", "Strava"], ({id, act, tap, ate}) => act("Sam", "2027-01-17", "garmin", "run", 8, 80) + act("Sam", "2027-01-19", "manual", "run", 4.2, 40) + tap("Sam", "2027-01-20") + act("Sam", "2026-12-30", "manual", "run", 20, 200) + ate("Sam", "2027-01-17", "2027-01-18") +
    `INSERT INTO member_stories (date, user_id, name, about, quote) VALUES ('2027-01-29', '${id.Idle}', 'Idle', 'x', 'y');` + `INSERT INTO profiles (user_id, data, updated) VALUES ('${id.Sam}', '${profile}', '2026-12-07');` + act("Metric", "2027-01-05", "manual", "run", 10, 90) + act("Metric", "2027-01-06", "manual", "bike", 20, 70) + `INSERT INTO settings (user_id, data) VALUES ('${id.Metric}', '{"units_pref":"metric"}') ON CONFLICT (user_id) DO UPDATE SET data = excluded.data;` +
    act("Strava", "2027-01-26", "strava", "run", 9, 90) + tap("Strava", "2027-01-12") + `INSERT INTO strava_links (user_id, athlete_id, access_token, refresh_token, expires_at) VALUES ('${id.Strava}', '1', 'x', 'x', 1);`, ({of, page}) => {
    const s = of("Sam")[0] || {}, k = of("Metric")[0] || {}, i = of("Idle")[0] || {}, v = of("Strava")[0] || {};
    ok(s.subject === "Your January, Sam" && /- 3 workouts\n- 12 miles\n- 2 days of food logged\n- Longest run: 8 miles on January 17/.test(s.text), "month: their own numbers, this month only " + JSON.stringify((s.text || "").slice(0, 400)));
    ok(/Next up is your .+\. What are you training for this spring\?/.test(s.text), "month: their next key session");
    ok([s, k, i, v].every(x => !/You asked/.test(x.text + x.html)) && !/You asked/.test(page), "month: nothing members asked for went live this week, so no line");
    ok(/16 km of running/.test(k.text) && /32 km of riding/.test(k.text), "month: in their own units");
    ok(i.subject && !/Your January/.test(i.subject) && /Log food faster/.test(i.text), "month: nothing logged, the usual email");
    ok(!/Meet Idle/.test(i.text), "story: never shown without that member's yes");
    ok(/- 1 workout\n/.test(v.text) && !/9 miles/.test(v.text) && /only from Strava aren't in these numbers/.test(v.text), "month: Strava workouts are left out, and it says so");
    ok(/get their own month instead/.test(page), "month: Matthew's page says who gets what");
  });
} catch(e){ ok(false, "test crashed: " + (e && e.stack)); }
console.log(failed ? `friday specials: ${failed} FAILED` : "friday specials: all checks pass");
process.exit(failed ? 1 : 0);
